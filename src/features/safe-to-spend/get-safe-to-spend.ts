"use server"

import { getAccountBalances } from "@/features/accounts"
import { canUse } from "@/features/billing"
import { getBudget } from "@/features/budgets/budget-actions"
import { getEventsWithProjection } from "@/features/events"
import { getInvestmentPlans } from "@/features/investments/investment-plans"
import { isLimitPreviewActive } from "@/features/onboarding"
import { getUserBySession } from "@/lib/auth"
import prisma from "@/lib/db"
import { buildPlanProgress } from "@/lib/engines/investment-plan"
import {
	calculateSafeToSpend,
	type SafeToSpendResult,
} from "@/lib/engines/safe-to-spend"
import {
	findUnrecordedBudget,
	type UnrecordedBudgetItem,
} from "@/lib/engines/unrecorded-budget"
import { addDays, type Cents } from "@/types/finance"

/** Quanto tempo para trás uma despesa planejada ainda é tratada como atrasada. */
const OVERDUE_LOOKBACK_DAYS = 31
/** Até onde procurar a próxima receita. */
const INCOME_SEARCH_DAYS = 62

export type GetSafeToSpendResult =
	| { success: true; data: SafeToSpendData }
	| { success: false; error: string }

export type SafeToSpendData = SafeToSpendResult & {
	investedBalance: Cents
	/** Orçado no mês atual e ainda não lançado: não entra no valor livre. */
	unrecordedBudget: UnrecordedBudgetItem[]
}

export async function getSafeToSpend(): Promise<GetSafeToSpendResult> {
	try {
		const user = await getUserBySession()
		if (!user) return { success: false, error: "Não autenticado" }

		const [canView, onboarding, settings] = await Promise.all([
			canUse(user.id, "spending-limit.view"),
			prisma.userOnboarding.findUnique({
				where: { userId: user.id },
				select: { limitPreviewStartedAt: true },
			}),
			prisma.userSettings.findUnique({ where: { userId: user.id } }),
		])
		if (
			!canView &&
			!isLimitPreviewActive(onboarding?.limitPreviewStartedAt)
		) {
			return {
				success: false,
				error: "O limite de gastos não está disponível no seu plano atual.",
			}
		}

		// Dia do calendário em Brasília, representado em UTC como os lançamentos.
		const today = new Date(
			`${new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })}T00:00:00Z`,
		)
		const searchEnd = addDays(today, INCOME_SEARCH_DAYS)

		const [balances, eventsResult, plansResult, installments, budgetResult] =
			await Promise.all([
				getAccountBalances(today),
				getEventsWithProjection(
					addDays(today, -OVERDUE_LOOKBACK_DAYS),
					searchEnd,
				),
				getInvestmentPlans(),
				prisma.debtInstallment.findMany({
					where: {
						debt: { userId: user.id, status: "ACTIVE" },
						dueDate: { lte: searchEnd },
						plannedAmount: { gt: 0 },
					},
					include: { debt: { select: { creditor: true, categoryId: true } } },
				}),
				getBudget(today.getUTCFullYear(), today.getUTCMonth() + 1),
			])
		if (!balances.success) return balances
		if (!eventsResult.success) return eventsResult
		if (!plansResult.success) return plansResult
		if (!budgetResult.success) return budgetResult

		const sumByKind = (investment: boolean) =>
			balances.accounts
				.filter((account) => (account.type === "INVESTMENT") === investment)
				.reduce((total, account) => total + account.currentBalance, 0)

		// Ocorrências geradas no passado não são pendências reais.
		const events = eventsResult.events.filter(
			(event) => !(event.id.startsWith("generated-") && event.date < today),
		)
		const isThisMonth = (date: Date) =>
			date.toISOString().slice(0, 7) === today.toISOString().slice(0, 7)

		const result = calculateSafeToSpend({
			today,
			cashBalance: sumByKind(false),
			accounts: balances.accounts,
			events,
			installments: installments.map((installment) => ({
				creditor: installment.debt.creditor,
				amount: installment.plannedAmount,
				dueDate: installment.dueDate,
			})),
			plans: plansResult.plans.map((plan) => ({
				accountId: plan.accountId,
				amount: plan.amount,
				frequency: plan.frequency,
				dayOfExecution: plan.dayOfExecution,
				startDate: plan.startDate,
				endDate: plan.endDate,
				isActive: plan.isActive,
				goalReached:
					buildPlanProgress({
						startingBalance: plan.startingBalance,
						plannedAmount: plan.amount,
						frequency: plan.frequency,
						targetAmount: plan.targetAmount,
						targetDate: plan.targetDate,
						today,
						movements: plan.movements.map((movement) => ({
							kind: movement.kind,
							amount: movement.amount,
							status: movement.event.status,
							date: movement.event.date,
						})),
					}).status === "ACHIEVED",
			})),
			safetyBuffer: settings?.safetyBuffer ?? 0,
		})

		const unrecordedBudget = findUnrecordedBudget({
			budgetItems: (budgetResult.budget?.items ?? []).map((item) => ({
				categoryId: item.categoryId,
				categoryName: item.category.name,
				groupType: item.category.categoryGroup.type,
				amount: item.amount,
			})),
			events: events.filter((event) => isThisMonth(event.date)),
			installments: installments
				.filter((installment) => isThisMonth(installment.dueDate))
				.map((installment) => ({
					categoryId: installment.debt.categoryId,
					amount: installment.plannedAmount,
				})),
		})

		return {
			success: true,
			data: {
				...result,
				investedBalance: sumByKind(true),
				unrecordedBudget,
			},
		}
	} catch (error) {
		console.error("Failed to calculate safe to spend:", error)
		return {
			success: false,
			error: "Não foi possível calcular quanto você pode gastar",
		}
	}
}
