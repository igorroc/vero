import { describe, expect, it } from "vitest"

import {
	buildMonthCashflow,
	buildValueScale,
	type MonthCashflowInput,
} from "./month-cashflow"

const day = (value: string) => new Date(`${value}T00:00:00Z`)

function event(
	date: string,
	amount: number,
	overrides: Partial<MonthCashflowInput["events"][number]> = {},
): MonthCashflowInput["events"][number] {
	return {
		description: "Lançamento",
		amount,
		type: amount > 0 ? "INCOME" : "EXPENSE",
		status: "PLANNED",
		date: day(date),
		accountId: "bank",
		...overrides,
	}
}

function build(overrides: Partial<MonthCashflowInput> = {}) {
	return buildMonthCashflow({
		year: 2026,
		month: 12,
		today: day("2026-12-10"),
		currentBalance: 500000,
		accounts: [
			{ id: "bank", type: "BANK" },
			{ id: "broker", type: "INVESTMENT" },
		],
		events: [],
		installments: [],
		safetyBuffer: 100000,
		...overrides,
	})
}

const at = (result: ReturnType<typeof build>, dateKey: string) =>
	result.days.find((item) => item.dateKey === dateKey)!

describe("buildMonthCashflow", () => {
	it("reconstrói o passado a partir do saldo de hoje", () => {
		const result = build({
			events: [
				event("2026-12-05", 200000, { status: "CONFIRMED" }),
				event("2026-12-08", -50000, { status: "CONFIRMED" }),
			],
		})
		expect(at(result, "2026-12-04").actual).toBe(350000)
		expect(at(result, "2026-12-05").actual).toBe(550000)
		expect(at(result, "2026-12-10").actual).toBe(500000)
		expect(at(result, "2026-12-11").actual).toBeNull()
		expect(result.received).toBe(200000)
		expect(result.spent).toBe(50000)
	})

	it("projeta entradas e saídas previstas a partir de hoje", () => {
		const result = build({
			events: [event("2026-12-15", -300000), event("2026-12-20", 800000)],
			installments: [
				{ description: "Parcela", amount: 50000, dueDate: day("2026-12-18") },
			],
		})
		expect(at(result, "2026-12-09").forecast).toBeNull()
		expect(at(result, "2026-12-10").forecast).toBe(500000)
		expect(at(result, "2026-12-15").forecast).toBe(200000)
		expect(at(result, "2026-12-18").forecast).toBe(150000)
		expect(result.endBalance).toBe(950000)
		expect(result.toReceive).toBe(800000)
		expect(result.toSpend).toBe(350000)
		// Menor saldo previsto (150000) menos a reserva.
		expect(result.usable).toBe(50000)
		expect(result.lowestDateKey).toBe("2026-12-18")
	})

	it("joga despesa atrasada para amanhã e não conta receita atrasada", () => {
		const result = build({
			events: [event("2026-12-02", -100000), event("2026-12-03", 900000)],
		})
		expect(at(result, "2026-12-11").forecast).toBe(400000)
		expect(result.toReceive).toBe(0)
	})

	it("trata aporte como saída e não conta com resgate planejado", () => {
		const result = build({
			events: [
				event("2026-12-12", -100000, {
					type: "TRANSFER",
					destinationAccountId: "broker",
				}),
				event("2026-12-13", -70000, {
					type: "TRANSFER",
					accountId: "broker",
					destinationAccountId: "bank",
				}),
			],
		})
		expect(result.endBalance).toBe(400000)
	})

	it("não conta transferência como entrada nem saída", () => {
		const transfer = {
			type: "TRANSFER" as const,
			status: "CONFIRMED" as const,
		}
		const result = build({
			events: [
				event("2026-12-02", -300000, {
					...transfer,
					destinationAccountId: "broker",
				}),
				event("2026-12-03", -200000, {
					...transfer,
					accountId: "broker",
					destinationAccountId: "bank",
				}),
				event("2026-12-12", -100000, {
					type: "TRANSFER",
					destinationAccountId: "broker",
				}),
			],
		})
		expect(result.received).toBe(0)
		expect(result.spent).toBe(0)
		expect(result.toSpend).toBe(0)
		// O saldo em conta continua mudando.
		expect(at(result, "2026-12-02").actual).toBe(300000)
		expect(result.endBalance).toBe(400000)
	})

	it("em mês futuro, parte do saldo já descontado o que vence antes", () => {
		const result = build({
			year: 2027,
			month: 1,
			events: [event("2026-12-20", -100000), event("2027-01-10", -50000)],
		})
		expect(result.days[0]?.forecast).toBe(400000)
		expect(result.endBalance).toBe(350000)
		expect(result.toSpend).toBe(50000)
	})

	it("em mês encerrado mostra só o realizado", () => {
		const result = build({
			month: 11,
			events: [event("2026-12-05", 200000, { status: "CONFIRMED" })],
		})
		expect(result.days.every((item) => item.forecast === null)).toBe(true)
		expect(result.days[29]?.actual).toBe(300000)
		expect(result.usable).toBeNull()
		expect(result.endBalance).toBeNull()
	})
})

describe("buildValueScale", () => {
	it("desce só um pouco abaixo do menor saldo", () => {
		const { domain, ticks } = buildValueScale([1610000, -80761, 100000])
		expect(domain[0]).toBeLessThan(-80761)
		expect(domain[0]).toBeGreaterThan(-200000)
		expect(ticks).toEqual([0, 500000, 1000000, 1500000])
	})

	it("começa no zero quando não há saldo negativo", () => {
		expect(buildValueScale([800000, 100000]).domain[0]).toBe(0)
		expect(buildValueScale([]).ticks[0]).toBe(0)
	})
})
