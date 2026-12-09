"use server"

import prisma from "@/lib/db"
import { getUserBySession } from "@/lib/auth"
import type {
	Event,
	EventType,
	EventStatus,
	EventPriority,
	CostType,
	RecurrenceFrequency,
} from "@prisma/client"
import { dollarsToCents } from "@/types/finance"
import { canManageInvestmentResource, canUse } from "@/features/billing"
import {
	applyDebtPaymentAmountChange,
	DebtChangeError,
} from "@/features/debts/debt-plan-persistence"

export interface UpdateEventInput {
	id: string
	accountId?: string
	categoryId?: string | null
	description?: string
	amount?: number // In dollars
	type?: EventType
	costType?: CostType | null
	status?: EventStatus
	priority?: EventPriority
	date?: Date
	recurrenceFrequency?: RecurrenceFrequency | null
	recurrenceEndDate?: Date | null
}

export type UpdateEventResult =
	{ success: true; event: Event } | { success: false; error: string }

export async function updateEvent(
	input: UpdateEventInput,
): Promise<UpdateEventResult> {
	try {
		const user = await getUserBySession()
		if (!user) {
			return { success: false, error: "Not authenticated" }
		}

		// Verify ownership
		const existing = await prisma.event.findFirst({
			where: {
				id: input.id,
				userId: user.id,
			},
			include: {
				account: { select: { type: true } },
				debtPayment: { select: { id: true } },
			},
		})

		if (!existing) {
			return { success: false, error: "Event not found" }
		}

		// A debt payment is a confirmed past expense tied to an installment: only
		// its amount, date, account and text can change, and the amount is
		// reflected in the debt.
		const debtPayment = existing.debtPayment
		if (debtPayment) {
			if (input.type !== undefined && input.type !== existing.type)
				return {
					success: false,
					error: "O tipo de um pagamento de dívida não pode ser alterado",
				}
			if (
				input.categoryId !== undefined &&
				input.categoryId !== existing.categoryId
			)
				return {
					success: false,
					error: "A categoria de um pagamento de dívida não pode ser alterada",
				}
			if (input.status !== undefined && input.status !== "CONFIRMED")
				return {
					success: false,
					error: "Um pagamento de dívida não pode ser cancelado ou planejado",
				}
			if (input.date !== undefined && input.date.getTime() > Date.now())
				return {
					success: false,
					error: "O pagamento de dívida deve ter data de hoje ou anterior",
				}
			if (!(await canUse(user.id, "debt-payments.manage")))
				return {
					success: false,
					error:
						"O plano atual não permite alterar pagamentos de dívidas.",
				}
		}

		let accountTypes = [existing.account.type]
		// If changing account, verify new account ownership
		if (input.accountId && input.accountId !== existing.accountId) {
			const newAccount = await prisma.account.findFirst({
				where: {
					id: input.accountId,
					userId: user.id,
				},
			})

			if (!newAccount) {
				return { success: false, error: "Account not found" }
			}
			accountTypes = [newAccount.type]
		}

		const eventType = input.type ?? existing.type
		if (
			!(await canManageInvestmentResource(user.id, accountTypes, eventType))
		) {
			return {
				success: false,
				error: "O plano atual não permite gerir investimentos.",
			}
		}
		if (input.categoryId !== undefined) {
			if (!input.categoryId) {
				return {
					success: false,
					error: "Categoria é obrigatória",
				}
			}

			const category = await prisma.category.findFirst({
				where: { id: input.categoryId, userId: user.id },
				select: { id: true, categoryGroup: { select: { type: true } } },
			})
			const isCompatible =
				category &&
				((eventType === "INCOME" && category.categoryGroup.type === "INCOME") ||
					(eventType === "INVESTMENT" &&
						category.categoryGroup.type === "INVESTMENT") ||
					(eventType === "EXPENSE" &&
						["ESSENTIAL", "LIFESTYLE"].includes(category.categoryGroup.type)))
			if (!isCompatible) return { success: false, error: "Categoria inválida" }
		}

		if (input.type === "EXPENSE" && !input.categoryId && !existing.categoryId) {
			return { success: false, error: "Categoria é obrigatória para despesas" }
		}

		// Build update data
		const updateData: Record<string, unknown> = {}

		if (input.accountId !== undefined) {
			updateData.accountId = input.accountId
		}

		if (input.categoryId !== undefined) {
			updateData.categoryId = input.categoryId
		}

		if (input.description !== undefined) {
			if (input.description.trim().length === 0) {
				return { success: false, error: "Description cannot be empty" }
			}
			updateData.description = input.description.trim()
		}

		if (input.amount !== undefined) {
			const eventType = input.type ?? existing.type
			let amountCents = dollarsToCents(Math.abs(input.amount))
			if (eventType === "EXPENSE" || eventType === "INVESTMENT") {
				amountCents = -amountCents
			}
			updateData.amount = amountCents
		}

		if (input.type !== undefined) {
			if (!["INCOME", "EXPENSE", "INVESTMENT"].includes(input.type)) {
				return { success: false, error: "Invalid event type" }
			}
			updateData.type = input.type

			// Only expenses retain a cost type.
			if (input.type !== "EXPENSE") {
				updateData.costType = null
			}
		}

		if (input.costType !== undefined) {
			const eventType = input.type ?? existing.type
			if (eventType === "EXPENSE") {
				updateData.costType = input.costType
			}
		}

		if (input.status !== undefined) {
			if (!["PLANNED", "CONFIRMED", "SKIPPED"].includes(input.status)) {
				return { success: false, error: "Invalid status" }
			}
			updateData.status = input.status
		}

		if (input.priority !== undefined) {
			if (!["REQUIRED", "IMPORTANT", "OPTIONAL"].includes(input.priority)) {
				return { success: false, error: "Invalid priority" }
			}
			updateData.priority = input.priority
		}

		if (input.date !== undefined) {
			updateData.date = input.date
		}

		if (input.recurrenceFrequency !== undefined) {
			updateData.recurrenceFrequency = input.recurrenceFrequency
		}

		if (input.recurrenceEndDate !== undefined) {
			updateData.recurrenceEndDate = input.recurrenceEndDate
		}

		const amountChanged =
			debtPayment !== null &&
			typeof updateData.amount === "number" &&
			Math.abs(updateData.amount) !== Math.abs(existing.amount)
		const event =
			debtPayment && amountChanged
				? await prisma.$transaction(
						async (tx) => {
							await applyDebtPaymentAmountChange(
								tx,
								user.id,
								debtPayment.id,
								Math.abs(updateData.amount as number),
							)
							return tx.event.update({
								where: { id: input.id, userId: user.id },
								data: updateData,
							})
						},
						{ isolationLevel: "Serializable" },
					)
				: await prisma.event.update({
						where: { id: input.id, userId: user.id },
						data: updateData,
					})

		return { success: true, event }
	} catch (error) {
		if (error instanceof DebtChangeError)
			return { success: false, error: error.message }
		console.error("Failed to update event:", error)
		return { success: false, error: "Failed to update event" }
	}
}

/**
 * Update event status (confirm, skip, etc.)
 */
export async function updateEventStatus(
	eventId: string,
	status: EventStatus,
): Promise<UpdateEventResult> {
	return updateEvent({ id: eventId, status })
}

/**
 * Confirm a planned event
 */
export async function confirmEvent(
	eventId: string,
): Promise<UpdateEventResult> {
	return updateEventStatus(eventId, "CONFIRMED")
}

/**
 * Skip a planned event
 */
export async function skipEvent(eventId: string): Promise<UpdateEventResult> {
	return updateEventStatus(eventId, "SKIPPED")
}

/**
 * Mark event as planned again
 */
export async function unconfirmEvent(
	eventId: string,
): Promise<UpdateEventResult> {
	return updateEventStatus(eventId, "PLANNED")
}

/**
 * Update event priority
 */
export async function updateEventPriority(
	eventId: string,
	priority: EventPriority,
): Promise<UpdateEventResult> {
	return updateEvent({ id: eventId, priority })
}
