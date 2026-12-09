"use server"

import prisma from "@/lib/db"
import { getUserBySession } from "@/lib/auth"
import { dollarsToCents, type Cents } from "@/types/finance"
import { planDebtPaymentChange } from "@/lib/engines/debt"
import { canUse } from "@/features/billing"
import {
	applyDebtPaymentAmountChange,
	DebtChangeError,
	debtPlanInclude,
} from "./debt-plan-persistence"

export interface DebtPaymentChangeSummary {
	paymentId: string
	debtId: string
	creditor: string
	installmentNumber: number
	installmentCount: number
	accountName: string
	oldAmount: Cents
	newAmount: Cents
	outstandingBefore: Cents
	outstandingAfter: Cents
	statusBefore: "ACTIVE" | "PAID" | "CANCELED"
	statusAfter: "ACTIVE" | "PAID"
	/** Somente as parcelas cujo valor previsto muda. */
	installments: Array<{
		number: number
		plannedBefore: Cents
		plannedAfter: Cents
	}>
	needsNewInstallments: boolean
}

export interface PreviewDebtPaymentChangeInput {
	paymentId?: string
	eventId?: string
	/** Novo valor do pagamento, em reais. */
	amount: number
}

export type PreviewDebtPaymentChangeResult =
	| { success: true; linked: false }
	| { success: true; linked: true; summary: DebtPaymentChangeSummary }
	| { success: false; error: string }

/**
 * Simula a correção do valor de um pagamento de dívida, a partir do id do
 * pagamento ou do lançamento que o representa. Se o lançamento não for um
 * pagamento de dívida, devolve `linked: false`.
 */
export async function previewDebtPaymentChange(
	input: PreviewDebtPaymentChangeInput,
): Promise<PreviewDebtPaymentChangeResult> {
	try {
		const user = await getUserBySession()
		if (!user) return { success: false, error: "Não autenticado" }
		if (!input.paymentId && !input.eventId)
			return { success: false, error: "Pagamento não informado" }
		const payment = await prisma.debtPayment.findFirst({
			where: {
				...(input.paymentId
					? { id: input.paymentId }
					: { eventId: input.eventId }),
				installment: { debt: { userId: user.id } },
			},
			select: {
				id: true,
				amount: true,
				event: { select: { account: { select: { name: true } } } },
				installment: {
					select: {
						id: true,
						number: true,
						debt: {
							select: {
								id: true,
								creditor: true,
								status: true,
								totalAmount: true,
								installmentCount: true,
								...debtPlanInclude,
							},
						},
					},
				},
			},
		})
		if (!payment) return { success: true, linked: false }
		const debt = payment.installment.debt
		if (debt.status === "CANCELED")
			return { success: false, error: "Esta dívida foi cancelada" }
		const newAmount = dollarsToCents(Math.abs(input.amount))
		const plan = planDebtPaymentChange({
			totalAmount: debt.totalAmount,
			installments: debt.installments.map((installment) => ({
				id: installment.id,
				number: installment.number,
				plannedAmount: installment.plannedAmount,
				payments: installment.payments.map((item) => ({
					id: item.id,
					amount: item.amount,
				})),
			})),
			change: { type: "UPDATE", paymentId: payment.id, amount: newAmount },
		})
		if (!plan.ok) return { success: false, error: plan.error }
		const outstandingBefore =
			debt.totalAmount -
			debt.installments
				.flatMap((installment) => installment.payments)
				.reduce((total, item) => total + item.amount, 0)
		return {
			success: true,
			linked: true,
			summary: {
				paymentId: payment.id,
				debtId: debt.id,
				creditor: debt.creditor,
				installmentNumber: payment.installment.number,
				installmentCount: debt.installmentCount,
				accountName: payment.event.account.name,
				oldAmount: payment.amount,
				newAmount,
				outstandingBefore,
				outstandingAfter: plan.outstanding,
				statusBefore: debt.status,
				statusAfter: plan.status,
				installments: plan.installments
					.filter((item) => item.plannedBefore !== item.plannedAfter)
					.map(({ number, plannedBefore, plannedAfter }) => ({
						number,
						plannedBefore,
						plannedAfter,
					})),
				needsNewInstallments: plan.needsNewInstallments,
			},
		}
	} catch (error) {
		console.error("Failed to preview debt payment change:", error)
		return { success: false, error: "Não foi possível simular a correção" }
	}
}

export interface CorrectDebtPaymentInput {
	paymentId: string
	/** Novo valor do pagamento, em reais. */
	amount: number
}

export type CorrectDebtPaymentResult =
	{ success: true } | { success: false; error: string }

/** Corrige o valor de um pagamento e reflete a mudança no lançamento e nas parcelas. */
export async function correctDebtPayment(
	input: CorrectDebtPaymentInput,
): Promise<CorrectDebtPaymentResult> {
	try {
		const user = await getUserBySession()
		if (!user) return { success: false, error: "Não autenticado" }
		if (!(await canUse(user.id, "debt-payments.manage")))
			return {
				success: false,
				error: "O plano atual não permite registrar pagamentos de dívidas.",
			}
		const amount = dollarsToCents(Math.abs(input.amount))
		await prisma.$transaction(
			(tx) =>
				applyDebtPaymentAmountChange(tx, user.id, input.paymentId, amount),
			{ isolationLevel: "Serializable" },
		)
		return { success: true }
	} catch (error) {
		if (error instanceof DebtChangeError)
			return { success: false, error: error.message }
		console.error("Failed to correct debt payment:", error)
		return { success: false, error: "Não foi possível corrigir o pagamento" }
	}
}
