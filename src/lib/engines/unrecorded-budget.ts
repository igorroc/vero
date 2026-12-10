/**
 * Despesas orçadas no mês que ainda não viraram lançamento (nem confirmado nem
 * planejado), como uma fatura de cartão que a pessoa esqueceu de registrar.
 * Motor puro, em centavos.
 */
import type { Cents } from "@/types/finance"

export interface UnrecordedBudgetInput {
	/** Itens do orçamento como a pessoa preencheu, sem somar parcelas de dívida. */
	budgetItems: Array<{
		categoryId: string
		categoryName: string
		groupType: "INCOME" | "ESSENTIAL" | "LIFESTYLE" | "INVESTMENT"
		amount: Cents
	}>
	/** Lançamentos do mês do orçamento. */
	events: Array<{
		categoryId: string | null
		status: "PLANNED" | "CONFIRMED" | "SKIPPED"
	}>
	/** Parcelas de dívida do mês: já são descontadas à parte. */
	installments: Array<{ categoryId: string; amount: Cents }>
}

export interface UnrecordedBudgetItem {
	categoryName: string
	amount: Cents
}

export function findUnrecordedBudget(
	input: UnrecordedBudgetInput,
): UnrecordedBudgetItem[] {
	const recorded = new Set(
		input.events
			.filter((event) => event.status !== "SKIPPED")
			.map((event) => event.categoryId),
	)
	return (
		input.budgetItems
			// Investimentos ficam com os planos de investimento, que já são reservados.
			.filter(
				(item) =>
					(item.groupType === "ESSENTIAL" || item.groupType === "LIFESTYLE") &&
					!recorded.has(item.categoryId),
			)
			.map((item) => ({
				categoryName: item.categoryName,
				amount:
					item.amount -
					input.installments
						.filter((installment) => installment.categoryId === item.categoryId)
						.reduce((total, installment) => total + installment.amount, 0),
			}))
			.filter((item) => item.amount > 0)
			.sort((a, b) => b.amount - a.amount)
	)
}
