import { describe, expect, it } from "vitest"
import {
	getMonthlyEquivalent,
	getNetWorthProgressPercent,
	getNetWorthStatus,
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

describe("getNetWorthStatus", () => {
	it("diferencia meta atingida, no caminho e atrasado", () => {
		expect(
			getNetWorthStatus({ current: 100, target: 100, projected: 100 }),
		).toBe("ACHIEVED")
		expect(getNetWorthStatus({ current: 10, target: 100, projected: 120 })).toBe(
			"ON_TRACK",
		)
		expect(getNetWorthStatus({ current: 10, target: 100, projected: 50 })).toBe(
			"BEHIND",
		)
	})
})

describe("getNetWorthProgressPercent", () => {
	it("limita entre 0 e 100 e trata meta invalida", () => {
		expect(getNetWorthProgressPercent(-500, 1000)).toBe(0)
		expect(getNetWorthProgressPercent(2000, 1000)).toBe(100)
		expect(getNetWorthProgressPercent(250, 1000)).toBe(25)
		expect(getNetWorthProgressPercent(250, 0)).toBe(0)
	})
})
