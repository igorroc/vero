"use server"

import prisma from "@/lib/db"
import { getUserBySession } from "@/lib/auth"
import type { Event } from "@prisma/client"
import { dollarsToCents } from "@/types/finance"
import {
	canManageInvestmentResource,
	canUse,
	withLimit,
} from "@/features/billing"

export interface RegisterInvestmentContributionInput {
	planId: string
	fromAccountId: string
	amount: number // In dollars, positive
	date: Date
	description?: string
}

export type RegisterInvestmentContributionResult =
	| { success: true; event: Event; confirmed: boolean; warning?: string }
	| { success: false; error: string }

/**
 * Register a contribution (aporte) to an investment plan.
 * Creates a TRANSFER from the source account to the plan's investment account,
 * linked to the plan through an InvestmentMovement. Dates in the future are
 * planned (projection only) and become part of the plan balance once confirmed.
 */
export async function registerInvestmentContribution(
	input: RegisterInvestmentContributionInput,
): Promise<RegisterInvestmentContributionResult> {
	try {
		const user = await getUserBySession()
		if (!user) return { success: false, error: "Não autenticado" }
		if (!(await canUse(user.id, "investment-plans.manage"))) {
			return {
				success: false,
				error: "O plano atual não permite gerir planos de investimento.",
			}
		}
		const amount = dollarsToCents(Math.abs(input.amount))
		if (!Number.isFinite(amount) || amount <= 0)
			return { success: false, error: "Informe um valor maior que zero" }
		if (Number.isNaN(input.date.getTime()))
			return { success: false, error: "Informe uma data válida" }

		const plan = await prisma.investmentPlan.findFirst({
			where: { id: input.planId, userId: user.id },
			select: {
				id: true,
				name: true,
				accountId: true,
				account: { select: { type: true } },
			},
		})
		if (!plan) return { success: false, error: "Plano não encontrado" }
		if (input.fromAccountId === plan.accountId)
			return {
				success: false,
				error: "Escolha uma conta de origem diferente da conta do plano",
			}

		const source = await prisma.account.findFirst({
			where: { id: input.fromAccountId, userId: user.id },
			select: {
				id: true,
				type: true,
				initialBalance: true,
				events: { where: { status: "CONFIRMED" }, select: { amount: true } },
				incomingTransfers: {
					where: { status: "CONFIRMED" },
					select: { amount: true },
				},
			},
		})
		if (!source) return { success: false, error: "Conta de origem não encontrada" }
		if (
			!(await canManageInvestmentResource(user.id, [
				source.type,
				plan.account.type,
			]))
		) {
			return {
				success: false,
				error: "O plano atual não permite gerir investimentos.",
			}
		}

		const sourceBalance =
			source.initialBalance +
			source.events.reduce((sum, event) => sum + event.amount, 0) -
			source.incomingTransfers.reduce((sum, event) => sum + event.amount, 0)
		// The date arrives as the user's local midnight: it is in the future only after now.
		const confirmed = input.date.getTime() <= Date.now()

		const result = await withLimit(
			user.id,
			"events.create.monthly",
			1,
			async (tx) => {
				const event = await tx.event.create({
					data: {
						userId: user.id,
						accountId: source.id,
						destinationAccountId: plan.accountId,
						description: input.description?.trim() || `Aporte - ${plan.name}`,
						amount: -amount,
						type: "TRANSFER",
						status: confirmed ? "CONFIRMED" : "PLANNED",
						date: input.date,
						isRecurrenceTemplate: false,
					},
				})
				await tx.investmentMovement.create({
					data: {
						planId: plan.id,
						eventId: event.id,
						kind: "CONTRIBUTION",
						amount,
					},
				})
				return event
			},
		)
		if (!result.allowed)
			return {
				success: false,
				error: "Você atingiu o limite mensal de lançamentos do seu plano.",
			}
		return {
			success: true,
			event: result.value,
			confirmed,
			warning:
				confirmed && sourceBalance < amount
					? "O aporte deixou a conta de origem com saldo negativo."
					: undefined,
		}
	} catch (error) {
		console.error("Failed to register investment contribution:", error)
		return { success: false, error: "Não foi possível registrar o aporte" }
	}
}

export type DeleteInvestmentMovementResult =
	{ success: true } | { success: false; error: string }

/** Remove a movement and the event that backs it, keeping plan and accounts consistent. */
export async function deleteInvestmentMovement(
	movementId: string,
): Promise<DeleteInvestmentMovementResult> {
	try {
		const user = await getUserBySession()
		if (!user) return { success: false, error: "Não autenticado" }
		const movement = await prisma.investmentMovement.findFirst({
			where: { id: movementId, plan: { userId: user.id } },
			select: { id: true, eventId: true },
		})
		if (!movement) return { success: false, error: "Movimentação não encontrada" }
		await prisma.$transaction([
			prisma.investmentMovement.delete({
				where: { id: movement.id, plan: { userId: user.id } },
			}),
			prisma.event.delete({
				where: { id: movement.eventId, userId: user.id },
			}),
		])
		return { success: true }
	} catch (error) {
		console.error("Failed to delete investment movement:", error)
		return { success: false, error: "Não foi possível excluir a movimentação" }
	}
}
