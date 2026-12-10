"use server"

import { withLimit } from "@/features/billing"
import { getUserBySession } from "@/lib/auth"
import prisma from "@/lib/db"
import {
	findSimilarExpenses,
	planExpenseEntries,
	type ExistingExpense,
	type PlannedExpensePlan,
	type PlannedExpenseRequest,
} from "@/lib/engines/planned-expenses"
import { addDays } from "@/types/finance"

const MAX_ENTRIES = 30

export type CreatePlannedExpensesResult =
	| ({ success: true; accountName: string } & PlannedExpensePlan)
	| { success: false; error: string; accounts?: string[] }

/** Despesas recentes e futuras da pessoa, para procurar parecidas. */
async function loadExistingExpenses(userId: string, today: Date) {
	return prisma.event.findMany({
		where: {
			userId,
			type: "EXPENSE",
			status: { not: "SKIPPED" },
			isRecurrenceTemplate: false,
			date: { gte: addDays(today, -62) },
		},
		select: {
			categoryId: true,
			description: true,
			amount: true,
			date: true,
			status: true,
		},
		orderBy: { date: "asc" },
	})
}

export type FindExistingExpensesResult =
	| {
			success: true
			items: Array<{
				categoryName: string
				amountCents: number
				similar: ExistingExpense[]
			}>
	  }
	| { success: false; error: string }

/** Para cada conta que se pretende lançar, o que já existe de parecido no mês. */
export async function findExistingExpenses(
	candidates: Array<{ categoryName: string; amountCents: number }>,
): Promise<FindExistingExpensesResult> {
	try {
		const user = await getUserBySession()
		if (!user) return { success: false, error: "Não autenticado" }
		const today = new Date()
		const [categories, existing] = await Promise.all([
			prisma.category.findMany({
				where: { userId: user.id },
				select: { id: true, name: true },
			}),
			loadExistingExpenses(user.id, today),
		])
		return {
			success: true,
			items: candidates.slice(0, MAX_ENTRIES).map((candidate) => ({
				...candidate,
				similar: findSimilarExpenses(
					{
						categoryId:
							categories.find(
								(category) =>
									category.name.trim().toLowerCase() ===
									candidate.categoryName.trim().toLowerCase(),
							)?.id ?? null,
						name: candidate.categoryName,
						amountCents: candidate.amountCents,
						date: null,
					},
					existing,
					today,
				),
			})),
		}
	} catch (error) {
		console.error("Failed to find existing expenses:", error)
		return { success: false, error: "Não foi possível consultar os lançamentos" }
	}
}

/**
 * Cria várias despesas PLANEJADAS de uma vez. Nunca confirma: o saldo real só
 * muda quando a pessoa confirmar o lançamento.
 */
export async function createPlannedExpenses(
	requests: PlannedExpenseRequest[],
	accountName?: string,
): Promise<CreatePlannedExpensesResult> {
	try {
		const user = await getUserBySession()
		if (!user) return { success: false, error: "Não autenticado" }
		if (requests.length === 0 || requests.length > MAX_ENTRIES) {
			return {
				success: false,
				error: `Envie de 1 a ${MAX_ENTRIES} despesas por vez.`,
			}
		}

		const today = new Date()
		const [accounts, categories, existing] = await Promise.all([
			prisma.account.findMany({
				where: { userId: user.id, isActive: true, type: { not: "INVESTMENT" } },
				select: { id: true, name: true },
				orderBy: { createdAt: "asc" },
			}),
			prisma.category.findMany({
				where: { userId: user.id },
				select: {
					id: true,
					name: true,
					categoryGroup: { select: { id: true, type: true } },
				},
			}),
			loadExistingExpenses(user.id, today),
		])

		const wanted = accountName?.trim().toLowerCase()
		const account = wanted
			? accounts.find((item) => item.name.trim().toLowerCase() === wanted)
			: accounts.length === 1
				? accounts[0]
				: undefined
		if (!account) {
			return {
				success: false,
				error: "Preciso saber de qual conta saem essas despesas.",
				accounts: accounts.map((item) => item.name),
			}
		}

		const plan = planExpenseEntries(requests, {
			today,
			categories: categories.map((category) => ({
				id: category.id,
				name: category.name,
				groupId: category.categoryGroup.id,
				groupType: category.categoryGroup.type,
			})),
			existing,
		})

		if (plan.toCreate.length > 0) {
			const created = await withLimit(
				user.id,
				"events.create.monthly",
				plan.toCreate.length,
				(tx) =>
					tx.event.createMany({
						data: plan.toCreate.map((entry) => ({
							...entry,
							userId: user.id,
							accountId: account.id,
							type: "EXPENSE" as const,
							costType: "RECURRENT" as const,
							status: "PLANNED" as const,
							priority: "IMPORTANT" as const,
						})),
					}),
			)
			if (!created.allowed) {
				return {
					success: false,
					error: "Você atingiu o limite mensal de lançamentos do seu plano.",
				}
			}
		}

		return { success: true, accountName: account.name, ...plan }
	} catch (error) {
		console.error("Failed to create planned expenses:", error)
		return { success: false, error: "Não foi possível criar os lançamentos" }
	}
}
