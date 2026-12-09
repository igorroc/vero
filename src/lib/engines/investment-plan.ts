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

/** Progresso limitado a 0-100%; sem meta válida retorna 0. */
export function getProgressPercent(
	current: Cents,
	target: Cents,
): number {
	if (target <= 0) return 0
	return Math.min(100, Math.max(0, (current / target) * 100))
}

// ============================================
// Plan balance, progress and metrics
// ============================================

export type InvestmentMovementKind = "CONTRIBUTION" | "WITHDRAWAL" | "YIELD"
export type InvestmentMovementStatus = "CONFIRMED" | "PLANNED" | "SKIPPED"

export interface InvestmentMovementInput {
	kind: InvestmentMovementKind
	amount: Cents // always positive
	status: InvestmentMovementStatus
	date: Date
}

/** Efeito de um movimento no saldo do plano. */
function signedAmount(movement: Pick<InvestmentMovementInput, "kind" | "amount">) {
	return movement.kind === "WITHDRAWAL" ? -movement.amount : movement.amount
}

/** Saldo do plano: saldo inicial + movimentos confirmados (aportes e juros somam, resgates subtraem). */
export function getPlanBalance(
	startingBalance: Cents,
	movements: InvestmentMovementInput[],
): Cents {
	return movements
		.filter((movement) => movement.status === "CONFIRMED")
		.reduce((total, movement) => total + signedAmount(movement), startingBalance)
}

/** Aportes futuros já agendados, que ainda não entram no saldo. */
export function getPlannedContributions(
	movements: InvestmentMovementInput[],
): Cents {
	return movements
		.filter(
			(movement) =>
				movement.kind === "CONTRIBUTION" && movement.status === "PLANNED",
		)
		.reduce((total, movement) => total + movement.amount, 0)
}

/** Total aportado e confirmado no mês de `today`. */
export function getMonthContributions(
	movements: InvestmentMovementInput[],
	today: Date,
): Cents {
	return movements
		.filter(
			(movement) =>
				movement.kind === "CONTRIBUTION" &&
				movement.status === "CONFIRMED" &&
				movement.date.getFullYear() === today.getFullYear() &&
				movement.date.getMonth() === today.getMonth(),
		)
		.reduce((total, movement) => total + movement.amount, 0)
}

export type PlanGoalStatus =
	| "NO_GOAL"
	| "ACHIEVED"
	| "ON_TRACK"
	| "BEHIND"

export interface PlanProgress {
	balance: Cents
	plannedContributions: Cents
	monthContributions: Cents
	/** Aporte planejado convertido para o mês. */
	plannedMonthly: Cents
	targetAmount: Cents | null
	remaining: Cents | null
	/** 0-100; 0 quando não há meta. */
	progressPercent: number
	status: PlanGoalStatus
	/** Com data alvo: quanto aportar por mês para chegar a tempo. */
	requiredMonthly: Cents | null
	/** Meses para atingir a meta mantendo o aporte planejado. */
	monthsToGoal: number | null
	/** Data estimada de conclusão mantendo o aporte planejado. */
	projectedDate: Date | null
	/** Meses até a data alvo (mínimo 1); null sem data alvo. */
	monthsUntilTarget: number | null
}

export interface PlanProgressInput {
	startingBalance: Cents
	movements: InvestmentMovementInput[]
	plannedAmount: Cents
	frequency: InvestmentPlanFrequency
	targetAmount?: Cents | null
	targetDate?: Date | null
	today: Date
}

function monthsBetween(from: Date, to: Date): number {
	return (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth())
}

function addMonths(date: Date, months: number): Date {
	const result = new Date(date.getFullYear(), date.getMonth() + months, 1)
	const lastDay = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate()
	result.setDate(Math.min(date.getDate(), lastDay))
	return result
}

/**
 * Resumo do plano. A métrica depende da configuração:
 * - meta + data alvo: aporte mensal necessário e se o aporte planejado basta;
 * - só meta: tempo e data estimada para concluir com o aporte planejado;
 * - sem meta: apenas saldo e aportes.
 */
export function buildPlanProgress(input: PlanProgressInput): PlanProgress {
	const balance = getPlanBalance(input.startingBalance, input.movements)
	const plannedMonthly = getMonthlyEquivalent(input.plannedAmount, input.frequency)
	const base = {
		balance,
		plannedContributions: getPlannedContributions(input.movements),
		monthContributions: getMonthContributions(input.movements, input.today),
		plannedMonthly,
	}
	const target = input.targetAmount ?? null

	if (target === null || target <= 0) {
		return {
			...base,
			targetAmount: null,
			remaining: null,
			progressPercent: 0,
			status: "NO_GOAL",
			requiredMonthly: null,
			monthsToGoal: null,
			projectedDate: null,
			monthsUntilTarget: null,
		}
	}

	const progressPercent = getProgressPercent(balance, target)
	const remaining = Math.max(0, target - balance)
	if (remaining === 0) {
		return {
			...base,
			targetAmount: target,
			remaining: 0,
			progressPercent,
			status: "ACHIEVED",
			requiredMonthly: 0,
			monthsToGoal: 0,
			projectedDate: input.today,
			monthsUntilTarget: null,
		}
	}

	const monthsToGoal =
		plannedMonthly > 0 ? Math.ceil(remaining / plannedMonthly) : null
	const projectedDate =
		monthsToGoal === null ? null : addMonths(input.today, monthsToGoal)
	const monthsUntilTarget = input.targetDate
		? Math.max(1, monthsBetween(input.today, input.targetDate))
		: null
	const requiredMonthly =
		monthsUntilTarget === null ? null : Math.ceil(remaining / monthsUntilTarget)
	const status: PlanGoalStatus =
		monthsToGoal === null
			? "BEHIND"
			: monthsUntilTarget === null || monthsToGoal <= monthsUntilTarget
				? "ON_TRACK"
				: "BEHIND"

	return {
		...base,
		targetAmount: target,
		remaining,
		progressPercent,
		status,
		requiredMonthly,
		monthsToGoal,
		projectedDate,
		monthsUntilTarget,
	}
}
