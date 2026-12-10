"use server"

import prisma from "@/lib/db"
import { getUserBySession } from "@/lib/auth"
import type {
	InvestmentPlan,
	InvestmentFrequency,
	Prisma,
} from "@prisma/client"
import { dollarsToCents } from "@/types/finance"
import { canUse } from "@/features/billing"
import {
	findAccountMovements,
	isValidDayOfExecution,
} from "@/lib/engines/investment-plan"

// ============================================
// GET
// ============================================

const planInclude = {
	account: { select: { name: true, type: true } },
	movements: {
		orderBy: { createdAt: "desc" },
		select: {
			id: true,
			kind: true,
			amount: true,
			event: {
				select: {
					id: true,
					status: true,
					date: true,
					description: true,
					accountId: true,
				},
			},
		},
	},
} satisfies Prisma.InvestmentPlanInclude

type InvestmentPlanRecord = Prisma.InvestmentPlanGetPayload<{
	include: typeof planInclude
}>

export type InvestmentPlanWithDetails = Omit<
	InvestmentPlanRecord,
	"movements"
> & {
	movements: Array<
		InvestmentPlanRecord["movements"][number] & {
			/** Veio do extrato da conta; é alterada ou excluída por lá. */
			automatic: boolean
		}
	>
}

export type GetInvestmentPlansResult =
	| { success: true; plans: InvestmentPlanWithDetails[] }
	| { success: false; error: string }

export async function getInvestmentPlans(): Promise<GetInvestmentPlansResult> {
	try {
		const user = await getUserBySession()
		if (!user) {
			return { success: false, error: "Not authenticated" }
		}
		const plans = await prisma.investmentPlan.findMany({
			where: {
				userId: user.id,
			},
			include: planInclude,
			orderBy: { createdAt: "asc" },
		})

		return { success: true, plans: await withAccountMovements(user.id, plans) }
	} catch (error) {
		console.error("Failed to get investment plans:", error)
		return { success: false, error: "Failed to fetch investment plans" }
	}
}

/** Junta aos planos o que aconteceu direto na conta de investimento deles. */
async function withAccountMovements(
	userId: string,
	plans: InvestmentPlanRecord[],
): Promise<InvestmentPlanWithDetails[]> {
	const accountIds = plans
		.filter((plan) => plan.account.type === "INVESTMENT")
		.map((plan) => plan.accountId)
	const events = accountIds.length
		? await prisma.event.findMany({
				where: {
					userId,
					status: { not: "SKIPPED" },
					OR: [
						{ accountId: { in: accountIds } },
						{ destinationAccountId: { in: accountIds } },
					],
				},
				select: {
					id: true,
					type: true,
					status: true,
					date: true,
					description: true,
					amount: true,
					accountId: true,
					destinationAccountId: true,
					createdAt: true,
					investmentMovement: { select: { planId: true } },
				},
			})
		: []
	const eventsById = new Map(events.map((event) => [event.id, event]))
	const found = findAccountMovements(
		plans.filter((plan) => accountIds.includes(plan.accountId)),
		events.map((event) => ({
			...event,
			linkedPlanId: event.investmentMovement?.planId ?? null,
		})),
	)

	return plans.map((plan) => ({
		...plan,
		movements: [
			...plan.movements.map((movement) => ({
				...movement,
				automatic: false,
			})),
			...found
				.filter((movement) => movement.planId === plan.id)
				.map((movement) => {
					const event = eventsById.get(movement.eventId)!
					return {
						id: `account-${plan.id}-${event.id}`,
						kind: movement.kind,
						amount: movement.amount,
						automatic: true,
						event: {
							id: event.id,
							status: event.status,
							date: event.date,
							description: event.description,
							accountId: event.accountId,
						},
					}
				}),
		].sort((a, b) => b.event.date.getTime() - a.event.date.getTime()),
	}))
}

// ============================================
// CREATE
// ============================================

export interface CreateInvestmentPlanInput {
	accountId: string
	name: string
	amount: number // In dollars
	frequency: InvestmentFrequency
	dayOfExecution?: number // Day of month/week
	startDate: Date
	endDate?: Date | null
	targetAmount?: number | null // In dollars
	targetDate?: Date | null
	startingBalance?: number // In dollars
}

export type CreateInvestmentPlanResult =
	{ success: true; plan: InvestmentPlan } | { success: false; error: string }

export async function createInvestmentPlan(
	input: CreateInvestmentPlanInput,
): Promise<CreateInvestmentPlanResult> {
	try {
		const user = await getUserBySession()
		if (!user) {
			return { success: false, error: "Not authenticated" }
		}
		if (!(await canUse(user.id, "investment-plans.manage"))) {
			return {
				success: false,
				error: "O plano atual não permite gerir planos de investimento.",
			}
		}

		// Verify account ownership
		const account = await prisma.account.findFirst({
			where: {
				id: input.accountId,
				userId: user.id,
			},
		})

		if (!account) {
			return { success: false, error: "Account not found" }
		}

		// Validate input
		if (!input.name || input.name.trim().length === 0) {
			return { success: false, error: "Plan name is required" }
		}

		if (input.amount <= 0) {
			return { success: false, error: "Amount must be positive" }
		}

		if (
			!isValidDayOfExecution(input.frequency, input.dayOfExecution ?? 1)
		) {
			return {
				success: false,
				error:
					"Dia de execução inválido: use 1-7 para semanal/quinzenal e 1-31 nos demais",
			}
		}

		const goalError = validateGoal(input)
		if (goalError) return { success: false, error: goalError }

		const plan = await prisma.investmentPlan.create({
			data: {
				userId: user.id,
				accountId: input.accountId,
				name: input.name.trim(),
				amount: dollarsToCents(input.amount),
				frequency: input.frequency,
				dayOfExecution: input.dayOfExecution ?? 1,
				startDate: input.startDate,
				endDate: input.endDate,
				isActive: true,
				targetAmount: input.targetAmount
					? dollarsToCents(input.targetAmount)
					: null,
				targetDate: input.targetAmount ? (input.targetDate ?? null) : null,
				startingBalance: dollarsToCents(input.startingBalance ?? 0),
			},
		})

		return { success: true, plan }
	} catch (error) {
		console.error("Failed to create investment plan:", error)
		return { success: false, error: "Failed to create investment plan" }
	}
}

// ============================================
// UPDATE
// ============================================

export interface UpdateInvestmentPlanInput {
	id: string
	name?: string
	amount?: number // In dollars
	frequency?: InvestmentFrequency
	dayOfExecution?: number
	endDate?: Date | null
	isActive?: boolean
	targetAmount?: number | null // In dollars; null removes the goal
	targetDate?: Date | null
	startingBalance?: number // In dollars
}

export type UpdateInvestmentPlanResult =
	{ success: true; plan: InvestmentPlan } | { success: false; error: string }

export async function updateInvestmentPlan(
	input: UpdateInvestmentPlanInput,
): Promise<UpdateInvestmentPlanResult> {
	try {
		const user = await getUserBySession()
		if (!user) {
			return { success: false, error: "Not authenticated" }
		}
		if (!(await canUse(user.id, "investment-plans.manage"))) {
			return {
				success: false,
				error: "O plano atual não permite gerir planos de investimento.",
			}
		}

		// Verify ownership
		const existing = await prisma.investmentPlan.findFirst({
			where: {
				id: input.id,
				userId: user.id,
			},
		})

		if (!existing) {
			return { success: false, error: "Investment plan not found" }
		}

		const nextFrequency = input.frequency ?? existing.frequency
		const nextDay = input.dayOfExecution ?? existing.dayOfExecution
		if (
			(input.frequency !== undefined || input.dayOfExecution !== undefined) &&
			!isValidDayOfExecution(nextFrequency, nextDay)
		) {
			return {
				success: false,
				error:
					"Dia de execução inválido: use 1-7 para semanal/quinzenal e 1-31 nos demais",
			}
		}

		const updateData: Record<string, unknown> = {}

		if (input.name !== undefined) {
			updateData.name = input.name.trim()
		}
		if (input.amount !== undefined) {
			updateData.amount = dollarsToCents(input.amount)
		}
		if (input.frequency !== undefined) {
			updateData.frequency = input.frequency
		}
		if (input.dayOfExecution !== undefined) {
			updateData.dayOfExecution = input.dayOfExecution
		}
		if (input.endDate !== undefined) {
			updateData.endDate = input.endDate
		}
		if (input.isActive !== undefined) {
			updateData.isActive = input.isActive
		}
		if (
			input.targetAmount !== undefined ||
			input.targetDate !== undefined ||
			input.startingBalance !== undefined
		) {
			const goalError = validateGoal({
				targetAmount:
					input.targetAmount === undefined
						? existing.targetAmount === null
							? null
							: existing.targetAmount / 100
						: input.targetAmount,
				targetDate:
					input.targetAmount === null
						? null
						: input.targetDate === undefined
							? existing.targetDate
							: input.targetDate,
				startingBalance: input.startingBalance,
			})
			if (goalError) return { success: false, error: goalError }
		}
		if (input.targetAmount !== undefined) {
			updateData.targetAmount = input.targetAmount
				? dollarsToCents(input.targetAmount)
				: null
			if (!input.targetAmount) updateData.targetDate = null
		}
		if (input.targetDate !== undefined && input.targetAmount !== null) {
			updateData.targetDate = input.targetDate
		}
		if (input.startingBalance !== undefined) {
			updateData.startingBalance = dollarsToCents(input.startingBalance)
		}

		const plan = await prisma.investmentPlan.update({
			where: { id: input.id, userId: user.id },
			data: updateData,
		})

		return { success: true, plan }
	} catch (error) {
		console.error("Failed to update investment plan:", error)
		return { success: false, error: "Failed to update investment plan" }
	}
}

// ============================================
// DELETE
// ============================================

export type DeleteInvestmentPlanResult =
	{ success: true } | { success: false; error: string }

export async function deleteInvestmentPlan(
	planId: string,
): Promise<DeleteInvestmentPlanResult> {
	try {
		const user = await getUserBySession()
		if (!user) {
			return { success: false, error: "Not authenticated" }
		}

		// Verify ownership
		const existing = await prisma.investmentPlan.findFirst({
			where: {
				id: planId,
				userId: user.id,
			},
		})

		if (!existing) {
			return { success: false, error: "Investment plan not found" }
		}

		await prisma.investmentPlan.delete({
			where: { id: planId, userId: user.id },
		})

		return { success: true }
	} catch (error) {
		console.error("Failed to delete investment plan:", error)
		return { success: false, error: "Failed to delete investment plan" }
	}
}

// ============================================
// HELPERS
// ============================================

import { getMonthlyInvestmentAmount } from "./utils"

/**
 * Get total monthly investment across all active plans
 */
export async function getTotalMonthlyInvestment(): Promise<number> {
	const user = await getUserBySession()
	if (!user) return 0

	const plans = await prisma.investmentPlan.findMany({
		where: {
			userId: user.id,
			isActive: true,
		},
	})

	return plans.reduce((total, plan) => {
		return total + getMonthlyInvestmentAmount(plan)
	}, 0)
}

function validateGoal(input: {
	targetAmount?: number | null
	targetDate?: Date | null
	startingBalance?: number
}): string | null {
	if (input.targetAmount != null && input.targetAmount < 0)
		return "A meta do plano deve ser positiva"
	if (input.startingBalance != null && input.startingBalance < 0)
		return "O saldo inicial não pode ser negativo"
	if (input.targetDate && !input.targetAmount)
		return "Informe o valor da meta para usar uma data alvo"
	return null
}
