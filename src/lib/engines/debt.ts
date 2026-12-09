import type { Cents } from "@/types/finance"

export interface DebtInstallmentPlan {
	number: number
	plannedAmount: Cents
	dueDate: Date
}

export function buildDebtInstallmentPlan(
	totalAmount: Cents,
	installmentCount: number,
	firstDueDate: Date,
): DebtInstallmentPlan[] {
	if (!Number.isInteger(totalAmount) || totalAmount <= 0) {
		throw new Error("O valor total deve ser maior que zero.")
	}
	if (!Number.isInteger(installmentCount) || installmentCount <= 0) {
		throw new Error("A quantidade de parcelas deve ser maior que zero.")
	}

	const baseAmount = Math.floor(totalAmount / installmentCount)
	const remainder = totalAmount % installmentCount

	return Array.from({ length: installmentCount }, (_, index) => ({
		number: index + 1,
		plannedAmount:
			baseAmount + (index === installmentCount - 1 ? remainder : 0),
		dueDate: addMonthsKeepingDay(firstDueDate, index),
	}))
}

export function distributeRemainingDebt(
	remainingAmount: Cents,
	installments: Array<{ id: string }>,
): Array<{ id: string; plannedAmount: Cents }> {
	if (installments.length === 0) return []
	const baseAmount = Math.floor(remainingAmount / installments.length)
	const remainder = remainingAmount % installments.length
	return installments.map((installment, index) => ({
		id: installment.id,
		plannedAmount:
			baseAmount + (index === installments.length - 1 ? remainder : 0),
	}))
}

export function canRegisterDebtPayment(paymentCount: number): boolean {
	return paymentCount === 0
}

function addMonthsKeepingDay(date: Date, months: number): Date {
	const result = new Date(
		Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1),
	)
	const lastDay = new Date(
		Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
	).getUTCDate()
	result.setUTCDate(Math.min(date.getUTCDate(), lastDay))
	return result
}

// ============================================
// Replanning after payment corrections or debt edits
// ============================================

export type DebtPlanStatus = "ACTIVE" | "PAID"

export interface DebtReplanInstallment {
	id: string
	number: number
	plannedAmount: Cents
	/** Valores pagos nesta parcela, já refletindo a mudança que está sendo simulada. */
	paymentAmounts: Cents[]
}

export interface DebtReplanInput {
	totalAmount: Cents
	installments: DebtReplanInstallment[]
}

export interface DebtReplanResult {
	outstanding: Cents
	status: DebtPlanStatus
	/** Todas as parcelas, com o valor previsto antes e depois. */
	installments: Array<{
		id: string
		number: number
		plannedBefore: Cents
		plannedAfter: Cents
	}>
	/** Há saldo devedor, mas nenhuma parcela pendente para recebê-lo. */
	needsNewInstallments: boolean
}

/**
 * Recalcula os valores previstos das parcelas a partir do saldo devedor.
 * - parcelas com pagamento ficam com previsto 0;
 * - parcelas em aberto anteriores à última parcela paga (atrasadas) mantêm o valor;
 * - o restante do saldo é dividido entre as parcelas em aberto posteriores,
 *   com o resto de centavos na última.
 * Dívida sem saldo fica quitada e todas as parcelas vão a 0.
 */
export function replanDebtInstallments(input: DebtReplanInput): DebtReplanResult {
	const installments = [...input.installments].sort((a, b) => a.number - b.number)
	const paid = installments.reduce(
		(total, installment) =>
			total + installment.paymentAmounts.reduce((sum, amount) => sum + amount, 0),
		0,
	)
	const outstanding = input.totalAmount - paid
	const hasPayment = (installment: DebtReplanInstallment) =>
		installment.paymentAmounts.length > 0
	const lastPaidNumber = installments.reduce(
		(last, installment) =>
			hasPayment(installment) ? Math.max(last, installment.number) : last,
		0,
	)

	const after = new Map<string, Cents>()
	if (outstanding <= 0) {
		for (const installment of installments) after.set(installment.id, 0)
	} else {
		const open = installments.filter((installment) => !hasPayment(installment))
		const kept = open.filter((installment) => installment.number < lastPaidNumber)
		const shared = open.filter(
			(installment) => installment.number > lastPaidNumber,
		)
		for (const installment of installments)
			if (hasPayment(installment)) after.set(installment.id, 0)
		for (const installment of kept)
			after.set(installment.id, installment.plannedAmount)
		const keptTotal = kept.reduce((sum, item) => sum + item.plannedAmount, 0)
		for (const item of distributeRemainingDebt(
			Math.max(0, outstanding - keptTotal),
			shared,
		))
			after.set(item.id, item.plannedAmount)
	}

	const plannedTotal = Array.from(after.values()).reduce(
		(sum, amount) => sum + amount,
		0,
	)
	return {
		outstanding,
		status: outstanding <= 0 ? "PAID" : "ACTIVE",
		installments: installments.map((installment) => ({
			id: installment.id,
			number: installment.number,
			plannedBefore: installment.plannedAmount,
			plannedAfter: after.get(installment.id) ?? installment.plannedAmount,
		})),
		needsNewInstallments: outstanding > 0 && outstanding > plannedTotal,
	}
}

export type DebtPaymentChange =
	| { type: "UPDATE"; paymentId: string; amount: Cents }
	| { type: "DELETE"; paymentId: string }

export interface DebtPaymentChangeInput {
	totalAmount: Cents
	installments: Array<{
		id: string
		number: number
		plannedAmount: Cents
		payments: Array<{ id: string; amount: Cents }>
	}>
	change: DebtPaymentChange
}

export type DebtPaymentChangeResult =
	| ({ ok: true } & DebtReplanResult)
	| { ok: false; error: string }

/** Simula a correção ou a remoção de um pagamento e devolve o novo plano da dívida. */
export function planDebtPaymentChange(
	input: DebtPaymentChangeInput,
): DebtPaymentChangeResult {
	const target = input.installments.some((installment) =>
		installment.payments.some((payment) => payment.id === input.change.paymentId),
	)
	if (!target) return { ok: false, error: "Pagamento não encontrado" }
	if (
		input.change.type === "UPDATE" &&
		(!Number.isInteger(input.change.amount) || input.change.amount <= 0)
	)
		return { ok: false, error: "Informe um valor maior que zero" }

	const result = replanDebtInstallments({
		totalAmount: input.totalAmount,
		installments: input.installments.map((installment) => ({
			id: installment.id,
			number: installment.number,
			plannedAmount: installment.plannedAmount,
			paymentAmounts: installment.payments.flatMap((payment) => {
				if (payment.id !== input.change.paymentId) return [payment.amount]
				return input.change.type === "UPDATE" ? [input.change.amount] : []
			}),
		})),
	})
	if (result.outstanding < 0)
		return { ok: false, error: "O pagamento não pode superar o saldo da dívida" }
	return { ok: true, ...result }
}

export type DebtUpdatePlanInput = Omit<DebtPaymentChangeInput, "change"> & {
	newTotalAmount: Cents
}

/** Simula a alteração do valor total da dívida. */
export function planDebtTotalChange(
	input: DebtUpdatePlanInput,
): DebtPaymentChangeResult {
	if (!Number.isInteger(input.newTotalAmount) || input.newTotalAmount <= 0)
		return { ok: false, error: "Informe um valor total maior que zero" }
	const paid = input.installments
		.flatMap((installment) => installment.payments)
		.reduce((sum, payment) => sum + payment.amount, 0)
	if (input.newTotalAmount < paid)
		return {
			ok: false,
			error: "O valor total não pode ser menor que o já pago",
		}
	return {
		ok: true,
		...replanDebtInstallments({
			totalAmount: input.newTotalAmount,
			installments: input.installments.map((installment) => ({
				id: installment.id,
				number: installment.number,
				plannedAmount: installment.plannedAmount,
				paymentAmounts: installment.payments.map((payment) => payment.amount),
			})),
		}),
	}
}
