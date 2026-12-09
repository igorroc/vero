"use server"

import prisma from "@/lib/db"
import { getUserBySession } from "@/lib/auth"
import { dollarsToCents, type Cents } from "@/types/finance"
import { planDebtTotalChange } from "@/lib/engines/debt"
import { canUse } from "@/features/billing"
import { debtPlanInclude, persistDebtReplan } from "./debt-plan-persistence"

type DebtStatusValue = "ACTIVE" | "PAID" | "CANCELED"

export interface UpdateDebtInput {
	debtId: string
	creditor: string
	description: string
	categoryId: string
	/** Novo valor total, em reais. */
	totalAmount: number
}

export interface DebtUpdateSummary {
	debtId: string
	creditor: { before: string; after: string }
	description: { before: string; after: string }
	categoryChanged: boolean
	totalAmount: { before: Cents; after: Cents }
	paidAmount: Cents
	outstanding: { before: Cents; after: Cents }
	status: { before: DebtStatusValue; after: "ACTIVE" | "PAID" }
	installments: Array<{
		number: number
		plannedBefore: Cents
		plannedAfter: Cents
	}>
	needsNewInstallments: boolean
}

export type DebtUpdatePreviewResult =
	{ success: true; summary: DebtUpdateSummary } | { success: false; error: string }

async function buildUpdateSummary(
	userId: string,
	input: UpdateDebtInput,
): Promise<
	| { ok: true; summary: DebtUpdateSummary; plan: ReturnType<typeof planDebtTotalChange> & { ok: true } }
	| { ok: false; error: string }
> {
	const creditor = input.creditor.trim()
	const description = input.description.trim()
	if (!creditor || !description)
		return { ok: false, error: "Credor e descrição são obrigatórios" }
	const debt = await prisma.debt.findFirst({
		where: { id: input.debtId, userId },
		include: debtPlanInclude,
	})
	if (!debt) return { ok: false, error: "Dívida não encontrada" }
	if (debt.status === "CANCELED")
		return { ok: false, error: "Esta dívida foi cancelada" }
	const hasPayments = debt.installments.some(
		(installment) => installment.payments.length > 0,
	)
	if (input.categoryId !== debt.categoryId) {
		if (hasPayments)
			return {
				ok: false,
				error:
					"A categoria não pode mudar depois que há pagamentos, pois eles já foram lançados nela.",
			}
		const category = await prisma.category.findFirst({
			where: { id: input.categoryId, userId, categoryGroupId: "debts" },
			select: { id: true },
		})
		if (!category)
			return { ok: false, error: "Selecione uma categoria do grupo Dívidas" }
	}
	const newTotal = dollarsToCents(input.totalAmount)
	const plan = planDebtTotalChange({
		totalAmount: debt.totalAmount,
		newTotalAmount: newTotal,
		installments: debt.installments.map((installment) => ({
			id: installment.id,
			number: installment.number,
			plannedAmount: installment.plannedAmount,
			payments: installment.payments.map((item) => ({
				id: item.id,
				amount: item.amount,
			})),
		})),
	})
	if (!plan.ok) return { ok: false, error: plan.error }
	const paidAmount = debt.installments
		.flatMap((installment) => installment.payments)
		.reduce((total, item) => total + item.amount, 0)
	return {
		ok: true,
		plan,
		summary: {
			debtId: debt.id,
			creditor: { before: debt.creditor, after: creditor },
			description: { before: debt.description, after: description },
			categoryChanged: input.categoryId !== debt.categoryId,
			totalAmount: { before: debt.totalAmount, after: newTotal },
			paidAmount,
			outstanding: {
				before: debt.totalAmount - paidAmount,
				after: plan.outstanding,
			},
			status: { before: debt.status, after: plan.status },
			installments: plan.installments
				.filter((item) => item.plannedBefore !== item.plannedAfter)
				.map(({ number, plannedBefore, plannedAfter }) => ({
					number,
					plannedBefore,
					plannedAfter,
				})),
			needsNewInstallments:
				plan.needsNewInstallments && debt.installments.length > 0,
		},
	}
}

export async function previewDebtUpdate(
	input: UpdateDebtInput,
): Promise<DebtUpdatePreviewResult> {
	try {
		const user = await getUserBySession()
		if (!user) return { success: false, error: "Não autenticado" }
		const result = await buildUpdateSummary(user.id, input)
		if (!result.ok) return { success: false, error: result.error }
		return { success: true, summary: result.summary }
	} catch (error) {
		console.error("Failed to preview debt update:", error)
		return { success: false, error: "Não foi possível simular a edição" }
	}
}

export async function updateDebt(
	input: UpdateDebtInput,
): Promise<{ success: true } | { success: false; error: string }> {
	try {
		const user = await getUserBySession()
		if (!user) return { success: false, error: "Não autenticado" }
		if (!(await canUse(user.id, "debts.manage")))
			return {
				success: false,
				error: "O plano atual não permite gerir dívidas.",
			}
		const result = await buildUpdateSummary(user.id, input)
		if (!result.ok) return { success: false, error: result.error }
		const { summary, plan } = result
		await prisma.$transaction(
			async (tx) => {
				await tx.debt.update({
					where: { id: input.debtId, userId: user.id },
					data: {
						creditor: summary.creditor.after,
						description: summary.description.after,
						categoryId: input.categoryId,
						totalAmount: summary.totalAmount.after,
					},
				})
				await persistDebtReplan(tx, user.id, input.debtId, plan)
			},
			{ isolationLevel: "Serializable" },
		)
		return { success: true }
	} catch (error) {
		console.error("Failed to update debt:", error)
		return { success: false, error: "Não foi possível editar a dívida" }
	}
}

export interface DebtDeletionSummary {
	debtId: string
	creditor: string
	paymentCount: number
	paidAmount: Cents
	openInstallmentCount: number
	/** Impacto nas contas se os pagamentos forem excluídos (valores devolvidos). */
	accounts: Array<{ name: string; amount: Cents }>
}

export type DebtDeletionPreviewResult =
	{ success: true; summary: DebtDeletionSummary } | { success: false; error: string }

export async function previewDebtDeletion(
	debtId: string,
): Promise<DebtDeletionPreviewResult> {
	try {
		const user = await getUserBySession()
		if (!user) return { success: false, error: "Não autenticado" }
		const debt = await prisma.debt.findFirst({
			where: { id: debtId, userId: user.id },
			select: {
				id: true,
				creditor: true,
				installments: {
					select: {
						plannedAmount: true,
						payments: {
							select: {
								amount: true,
								event: { select: { account: { select: { name: true } } } },
							},
						},
					},
				},
			},
		})
		if (!debt) return { success: false, error: "Dívida não encontrada" }
		const payments = debt.installments.flatMap((item) => item.payments)
		const byAccount = new Map<string, Cents>()
		for (const payment of payments) {
			const name = payment.event.account.name
			byAccount.set(name, (byAccount.get(name) ?? 0) + payment.amount)
		}
		return {
			success: true,
			summary: {
				debtId: debt.id,
				creditor: debt.creditor,
				paymentCount: payments.length,
				paidAmount: payments.reduce((total, item) => total + item.amount, 0),
				openInstallmentCount: debt.installments.filter(
					(item) => item.plannedAmount > 0 && item.payments.length === 0,
				).length,
				accounts: Array.from(byAccount, ([name, amount]) => ({ name, amount })),
			},
		}
	} catch (error) {
		console.error("Failed to preview debt deletion:", error)
		return { success: false, error: "Não foi possível simular a exclusão" }
	}
}

export interface DeleteDebtInput {
	debtId: string
	/** Exclui também os lançamentos dos pagamentos; senão eles ficam como despesas avulsas. */
	deletePayments: boolean
}

export async function deleteDebt(
	input: DeleteDebtInput,
): Promise<{ success: true } | { success: false; error: string }> {
	try {
		const user = await getUserBySession()
		if (!user) return { success: false, error: "Não autenticado" }
		if (!(await canUse(user.id, "debts.manage")))
			return {
				success: false,
				error: "O plano atual não permite gerir dívidas.",
			}
		await prisma.$transaction(async (tx) => {
			const debt = await tx.debt.findFirst({
				where: { id: input.debtId, userId: user.id },
				select: { id: true },
			})
			if (!debt) throw new Error("NOT_FOUND")
			const payments = await tx.debtPayment.findMany({
				where: { installment: { debtId: debt.id } },
				select: { eventId: true },
			})
			// Payments restrict their entries, so they go first.
			await tx.debtPayment.deleteMany({
				where: { installment: { debtId: debt.id } },
			})
			if (input.deletePayments && payments.length > 0)
				await tx.event.deleteMany({
					where: {
						id: { in: payments.map((payment) => payment.eventId) },
						userId: user.id,
					},
				})
			await tx.debt.delete({ where: { id: debt.id, userId: user.id } })
		})
		return { success: true }
	} catch (error) {
		if (error instanceof Error && error.message === "NOT_FOUND")
			return { success: false, error: "Dívida não encontrada" }
		console.error("Failed to delete debt:", error)
		return { success: false, error: "Não foi possível excluir a dívida" }
	}
}
