import { describe, expect, it } from "vitest"
import {
	buildPlanProgress,
	getMonthlyEquivalent,
	getProgressPercent,
	getPlanAmountWarnings,
	isValidDayOfExecution,
} from "./investment-plan"

describe("getMonthlyEquivalent", () => {
	it("converte por razoes exatas e arredonda so no resultado", () => {
		expect(getMonthlyEquivalent(10000, "MONTHLY")).toBe(10000)
		expect(getMonthlyEquivalent(10000, "WEEKLY")).toBe(43333)
		expect(getMonthlyEquivalent(10000, "BIWEEKLY")).toBe(21667)
		expect(getMonthlyEquivalent(120000, "YEARLY")).toBe(10000)
	})

	it("sempre retorna centavos inteiros", () => {
		expect(Number.isInteger(getMonthlyEquivalent(12345, "WEEKLY"))).toBe(true)
		expect(Number.isInteger(getMonthlyEquivalent(12345, "YEARLY"))).toBe(true)
	})
})

describe("isValidDayOfExecution", () => {
	it("limita semanal e quinzenal a 1-7 e os demais a 1-31", () => {
		expect(isValidDayOfExecution("WEEKLY", 7)).toBe(true)
		expect(isValidDayOfExecution("WEEKLY", 8)).toBe(false)
		expect(isValidDayOfExecution("BIWEEKLY", 0)).toBe(false)
		expect(isValidDayOfExecution("MONTHLY", 31)).toBe(true)
		expect(isValidDayOfExecution("MONTHLY", 32)).toBe(false)
		expect(isValidDayOfExecution("YEARLY", 1.5)).toBe(false)
	})
})

describe("getPlanAmountWarnings", () => {
	it("avisa quando o aporte mensal supera a meta ou o saldo total", () => {
		expect(
			getPlanAmountWarnings({
				amount: 10000000,
				frequency: "MONTHLY",
				goalTarget: 10000000 - 1,
				totalBalance: 1789548,
			}),
		).toEqual(["EXCEEDS_GOAL", "EXCEEDS_BALANCE"])
	})

	it("nao avisa quando o aporte e razoavel ou faltam referencias", () => {
		expect(
			getPlanAmountWarnings({
				amount: 700000,
				frequency: "MONTHLY",
				goalTarget: 10000000,
				totalBalance: 1789548,
			}),
		).toEqual([])
		expect(getPlanAmountWarnings({ amount: 99999999, frequency: "MONTHLY" }))
			.toEqual([])
	})

	it("compara usando o equivalente mensal", () => {
		expect(
			getPlanAmountWarnings({
				amount: 1200000,
				frequency: "YEARLY",
				goalTarget: 100000,
				totalBalance: null,
			}),
		).toEqual([])
	})
})

describe("getProgressPercent", () => {
	it("limita entre 0 e 100 e trata meta invalida", () => {
		expect(getProgressPercent(-500, 1000)).toBe(0)
		expect(getProgressPercent(2000, 1000)).toBe(100)
		expect(getProgressPercent(250, 1000)).toBe(25)
		expect(getProgressPercent(250, 0)).toBe(0)
	})
})

describe("buildPlanProgress", () => {
	const today = new Date(2026, 11, 9)
	const base = {
		startingBalance: 2000000,
		plannedAmount: 500000,
		frequency: "MONTHLY" as const,
		today,
	}
	const movement = (
		kind: "CONTRIBUTION" | "WITHDRAWAL" | "YIELD",
		amount: number,
		status: "CONFIRMED" | "PLANNED" | "SKIPPED" = "CONFIRMED",
		date = new Date(2026, 11, 2),
	) => ({ kind, amount, status, date })

	it("soma aportes e juros, subtrai resgates e ignora planejados e ignorados", () => {
		const result = buildPlanProgress({
			...base,
			movements: [
				movement("CONTRIBUTION", 100000),
				movement("YIELD", 5000),
				movement("WITHDRAWAL", 30000),
				movement("CONTRIBUTION", 999, "PLANNED"),
				movement("CONTRIBUTION", 888, "SKIPPED"),
			],
		})
		expect(result.balance).toBe(2000000 + 100000 + 5000 - 30000)
		expect(result.plannedContributions).toBe(999)
		expect(result.monthContributions).toBe(100000)
	})

	it("sem meta retorna apenas saldo e aportes", () => {
		const result = buildPlanProgress({ ...base, movements: [] })
		expect(result.status).toBe("NO_GOAL")
		expect(result.requiredMonthly).toBeNull()
		expect(result.monthsToGoal).toBeNull()
	})

	it("so meta: calcula meses e data para concluir com o aporte planejado", () => {
		const result = buildPlanProgress({
			...base,
			targetAmount: 6000000,
			movements: [],
		})
		expect(result.remaining).toBe(4000000)
		expect(result.monthsToGoal).toBe(8)
		expect(result.projectedDate).toEqual(new Date(2027, 7, 9))
		expect(result.requiredMonthly).toBeNull()
		expect(result.status).toBe("ON_TRACK")
		expect(result.progressPercent).toBeCloseTo(33.33, 1)
	})

	it("meta e data: calcula o aporte mensal necessario e se esta atrasado", () => {
		const result = buildPlanProgress({
			...base,
			targetAmount: 6000000,
			targetDate: new Date(2027, 5, 9),
			movements: [],
		})
		expect(result.monthsUntilTarget).toBe(6)
		expect(result.requiredMonthly).toBe(666667)
		expect(result.monthsToGoal).toBe(8)
		expect(result.status).toBe("BEHIND")
	})

	it("meta e data: esta no caminho quando o aporte planejado basta", () => {
		const result = buildPlanProgress({
			...base,
			targetAmount: 6000000,
			targetDate: new Date(2027, 11, 9),
			movements: [],
		})
		expect(result.requiredMonthly).toBe(333334)
		expect(result.status).toBe("ON_TRACK")
	})

	it("marca meta atingida e limita o progresso a 100%", () => {
		const result = buildPlanProgress({
			...base,
			targetAmount: 1500000,
			movements: [],
		})
		expect(result.status).toBe("ACHIEVED")
		expect(result.remaining).toBe(0)
		expect(result.progressPercent).toBe(100)
		expect(result.requiredMonthly).toBe(0)
	})

	it("data alvo no passado exige o restante em um mes", () => {
		const result = buildPlanProgress({
			...base,
			targetAmount: 6000000,
			targetDate: new Date(2026, 0, 1),
			movements: [],
		})
		expect(result.monthsUntilTarget).toBe(1)
		expect(result.requiredMonthly).toBe(4000000)
		expect(result.status).toBe("BEHIND")
	})
})
