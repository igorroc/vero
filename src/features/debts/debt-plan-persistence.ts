import type { Prisma } from "@prisma/client"
import {
	planDebtPaymentChange,
	type DebtReplanResult,
} from "@/lib/engines/debt"
import type { Cents } from "@/types/finance"

/** Erro de regra de negócio que deve desfazer a transação e voltar como mensagem. */
export class DebtChangeError extends Error {}

export const debtPlanInclude = {
	installments: {
		orderBy: { number: "asc" },
		include: { payments: { select: { id: true, amount: true, eventId: true } } },
	},
} satisfies Prisma.DebtInclude

/** Grava o novo plano da dívida usando poucas operações em lote. */
export async function persistDebtReplan(
	tx: Prisma.TransactionClient,
	userId: string,
	debtId: string,
	result: DebtReplanResult,
) {
	const byAmount = new Map<Cents, string[]>()
	for (const installment of result.installments) {
		if (installment.plannedAfter === installment.plannedBefore) continue
		byAmount.set(installment.plannedAfter, [
			...(byAmount.get(installment.plannedAfter) ?? []),
			installment.id,
		])
	}
	await Promise.all(
		Array.from(byAmount.entries()).map(([plannedAmount, ids]) =>
			tx.debtInstallment.updateMany({
				where: { id: { in: ids }, debtId, debt: { userId } },
				data: { plannedAmount },
			}),
		),
	)
	await tx.debt.update({
		where: { id: debtId, userId },
		data: { status: result.status },
	})
}

/**
 * Altera o valor de um pagamento de dívida: atualiza o pagamento, o lançamento
 * que o representa, as parcelas e o status da dívida. Deve rodar numa transação.
 */
export async function applyDebtPaymentAmountChange(
	tx: Prisma.TransactionClient,
	userId: string,
	paymentId: string,
	newAmount: Cents,
): Promise<DebtReplanResult> {
	const payment = await tx.debtPayment.findFirst({
		where: { id: paymentId, installment: { debt: { userId } } },
		select: {
			id: true,
			eventId: true,
			installment: {
				select: {
					debt: {
						select: {
							id: true,
							status: true,
							totalAmount: true,
							...debtPlanInclude,
						},
					},
				},
			},
		},
	})
	if (!payment) throw new DebtChangeError("Pagamento não encontrado")
	const debt = payment.installment.debt
	if (debt.status === "CANCELED")
		throw new DebtChangeError("Esta dívida foi cancelada")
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
		change: { type: "UPDATE", paymentId, amount: newAmount },
	})
	if (!plan.ok) throw new DebtChangeError(plan.error)
	await tx.debtPayment.update({
		where: { id: payment.id, installment: { debt: { userId } } },
		data: { amount: newAmount },
	})
	await tx.event.update({
		where: { id: payment.eventId, userId },
		data: { amount: -newAmount },
	})
	await persistDebtReplan(tx, userId, debt.id, plan)
	return plan
}
