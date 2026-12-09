import {
	buildPlanProgress,
	type PlanProgress,
} from "@/lib/engines/investment-plan"
import type { InvestmentPlanWithAccount } from "./investment-plan-types"

/** Converte um plano carregado do servidor no resumo calculado pelo motor. */
export function getPlanProgress(
	plan: InvestmentPlanWithAccount,
	today: Date = new Date(),
): PlanProgress {
	return buildPlanProgress({
		startingBalance: plan.startingBalance,
		plannedAmount: plan.amount,
		frequency: plan.frequency,
		targetAmount: plan.targetAmount,
		targetDate: plan.targetDate ? new Date(plan.targetDate) : null,
		today,
		movements: plan.movements.map((movement) => ({
			kind: movement.kind,
			amount: movement.amount,
			status: movement.event.status,
			date: new Date(movement.event.date),
		})),
	})
}

export function formatMonthYear(date: Date): string {
	return new Intl.DateTimeFormat("pt-BR", {
		month: "short",
		year: "numeric",
	}).format(date)
}

export function formatMonths(months: number): string {
	if (months < 12) return `${months} ${months === 1 ? "mês" : "meses"}`
	const years = Math.floor(months / 12)
	const rest = months % 12
	const yearsLabel = `${years} ${years === 1 ? "ano" : "anos"}`
	return rest === 0
		? yearsLabel
		: `${yearsLabel} e ${rest} ${rest === 1 ? "mês" : "meses"}`
}
