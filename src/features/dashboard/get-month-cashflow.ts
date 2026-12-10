"use server"

import { getAccountBalances } from "@/features/accounts/get-account-balances"
import { getEventsWithProjection } from "@/features/events/get-events"
import { getUserBySession } from "@/lib/auth"
import prisma from "@/lib/db"
import {
	buildMonthCashflow,
	type MonthCashflow,
} from "@/lib/engines/month-cashflow"
import { addDays } from "@/types/finance"

export type GetMonthCashflowResult =
	{ success: true; data: MonthCashflow } | { success: false; error: string }

export async function getMonthCashflow(
	year: number,
	month: number,
): Promise<GetMonthCashflowResult> {
	try {
		const user = await getUserBySession()
		if (!user) return { success: false, error: "Não autenticado" }
		if (
			!Number.isInteger(year) ||
			year < 2000 ||
			year > 2100 ||
			!Number.isInteger(month) ||
			month < 1 ||
			month > 12
		) {
			return { success: false, error: "Período inválido" }
		}

		// Dia do calendário em Brasília, representado em UTC como os lançamentos.
		const today = new Date(
			`${new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })}T00:00:00Z`,
		)
		const monthStart = new Date(Date.UTC(year, month - 1, 1))
		const monthEnd = new Date(Date.UTC(year, month, 0))
		const overdueStart = addDays(today, -31)
		const from = monthStart < overdueStart ? monthStart : overdueStart
		const to = monthEnd > today ? monthEnd : today

		const [balances, eventsResult, installments, settings] = await Promise.all([
			getAccountBalances(today),
			getEventsWithProjection(from, to),
			prisma.debtInstallment.findMany({
				where: {
					debt: { userId: user.id, status: "ACTIVE" },
					dueDate: { lte: addDays(monthEnd, 1) },
					plannedAmount: { gt: 0 },
				},
				include: { debt: { select: { creditor: true } } },
			}),
			prisma.userSettings.findUnique({ where: { userId: user.id } }),
		])
		if (!balances.success) return balances
		if (!eventsResult.success) return eventsResult

		return {
			success: true,
			data: buildMonthCashflow({
				year,
				month,
				today,
				currentBalance: balances.accounts
					.filter((account) => account.type !== "INVESTMENT")
					.reduce((total, account) => total + account.currentBalance, 0),
				accounts: balances.accounts,
				// Ocorrências geradas no passado não são pendências reais.
				events: eventsResult.events.filter(
					(event) => !(event.id.startsWith("generated-") && event.date < today),
				),
				installments: installments.map((installment) => ({
					description: `Parcela de dívida - ${installment.debt.creditor}`,
					amount: installment.plannedAmount,
					dueDate: installment.dueDate,
				})),
				safetyBuffer: settings?.safetyBuffer ?? 0,
			}),
		}
	} catch (error) {
		console.error("Failed to get month cashflow:", error)
		return { success: false, error: "Não foi possível carregar o gráfico" }
	}
}
