import type { Cents } from "@/types/finance"

export type InvestmentPlanFrequency =
	"WEEKLY" | "BIWEEKLY" | "MONTHLY" | "YEARLY"

/** Ocorrências por mês, em razões exatas (ADR-001). */
const OCCURRENCES_PER_MONTH: Record<InvestmentPlanFrequency, number> = {
	WEEKLY: 52 / 12,
	BIWEEKLY: 26 / 12,
	MONTHLY: 1,
	YEARLY: 1 / 12,
}

export const investmentFrequencyLabels: Record<
	InvestmentPlanFrequency,
	{ name: string; per: string }
> = {
	WEEKLY: { name: "Semanal", per: "semana" },
	BIWEEKLY: { name: "Quinzenal", per: "quinzena" },
	MONTHLY: { name: "Mensal", per: "mês" },
	YEARLY: { name: "Anual", per: "ano" },
}

/** Aporte convertido para o mês, arredondado somente no resultado (HALF_UP). */
export function getMonthlyEquivalent(
	amount: Cents,
	frequency: InvestmentPlanFrequency,
): Cents {
	return Math.round(amount * OCCURRENCES_PER_MONTH[frequency])
}

/** Intervalo válido do dia de execução: dia da semana (1-7) ou do mês (1-31). */
export function getDayOfExecutionRange(frequency: InvestmentPlanFrequency): {
	min: number
	max: number
} {
	return frequency === "WEEKLY" || frequency === "BIWEEKLY"
		? { min: 1, max: 7 }
		: { min: 1, max: 31 }
}

export function isValidDayOfExecution(
	frequency: InvestmentPlanFrequency,
	day: number,
): boolean {
	const { min, max } = getDayOfExecutionRange(frequency)
	return Number.isInteger(day) && day >= min && day <= max
}

export type PlanAmountWarning = "EXCEEDS_GOAL" | "EXCEEDS_BALANCE"

/**
 * Detecta aportes suspeitos, como digitar o valor da meta no lugar do aporte.
 * `goalTarget` e `totalBalance` são opcionais: sem eles, o aviso não se aplica.
 */
export function getPlanAmountWarnings(input: {
	amount: Cents
	frequency: InvestmentPlanFrequency
	goalTarget?: Cents | null
	totalBalance?: Cents | null
}): PlanAmountWarning[] {
	const monthly = getMonthlyEquivalent(input.amount, input.frequency)
	const warnings: PlanAmountWarning[] = []
	if (input.goalTarget != null && monthly > input.goalTarget)
		warnings.push("EXCEEDS_GOAL")
	if (input.totalBalance != null && monthly > input.totalBalance)
		warnings.push("EXCEEDS_BALANCE")
	return warnings
}

export type NetWorthStatus = "ACHIEVED" | "ON_TRACK" | "BEHIND"

export function getNetWorthStatus(input: {
	current: Cents
	target: Cents
	projected: Cents
}): NetWorthStatus {
	if (input.current >= input.target) return "ACHIEVED"
	return input.projected >= input.target ? "ON_TRACK" : "BEHIND"
}

/** Progresso limitado a 0-100%; sem meta válida retorna 0. */
export function getNetWorthProgressPercent(
	current: Cents,
	target: Cents,
): number {
	if (target <= 0) return 0
	return Math.min(100, Math.max(0, (current / target) * 100))
}
