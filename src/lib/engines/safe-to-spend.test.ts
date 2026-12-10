import { describe, expect, it } from "vitest"

import {
	calculateSafeToSpend,
	type SafeToSpendEvent,
	type SafeToSpendInput,
	type SafeToSpendPlan,
} from "./safe-to-spend"

const day = (value: string) => new Date(`${value}T00:00:00Z`)

function event(overrides: Partial<SafeToSpendEvent>): SafeToSpendEvent {
	return {
		description: "Lançamento",
		amount: -10000,
		type: "EXPENSE",
		status: "PLANNED",
		priority: "IMPORTANT",
		date: day("2026-12-15"),
		accountId: "bank",
		destinationAccountId: null,
		...overrides,
	}
}

const salary = event({
	description: "Salário",
	type: "INCOME",
	amount: 800000,
	date: day("2027-01-05"),
})

function plan(overrides: Partial<SafeToSpendPlan> = {}): SafeToSpendPlan {
	return {
		accountId: "broker",
		amount: 100000,
		frequency: "MONTHLY",
		dayOfExecution: 20,
		startDate: day("2026-01-01"),
		endDate: null,
		isActive: true,
		goalReached: false,
		...overrides,
	}
}

function calculate(overrides: Partial<SafeToSpendInput> = {}) {
	return calculateSafeToSpend({
		today: day("2026-12-10"),
		cashBalance: 500000,
		accounts: [
			{ id: "bank", type: "BANK" },
			{ id: "broker", type: "INVESTMENT" },
		],
		events: [salary],
		installments: [],
		plans: [],
		safetyBuffer: 0,
		...overrides,
	})
}

describe("calculateSafeToSpend", () => {
	it("vai até o próximo salário, atravessando a virada do mês", () => {
		const result = calculate({
			events: [
				salary,
				event({ amount: -100000, date: day("2026-12-20") }),
				event({ amount: -50000, date: day("2027-01-02") }),
				// No dia do salário em diante, quem paga é o salário.
				event({ amount: -70000, date: day("2027-01-05") }),
			],
		})
		expect(result.horizonSource).toBe("NEXT_INCOME")
		expect(result.days).toBe(26)
		expect(result.bills).toBe(150000)
		expect(result.available).toBe(350000)
		expect(result.perDay).toBe(Math.floor(350000 / 26))
		expect(result.perWeek).toBe(Math.floor((350000 * 7) / 26))
	})

	it("reserva contas de hoje e atrasadas, e ignora as já pagas ou puladas", () => {
		const result = calculate({
			events: [
				salary,
				event({ amount: -1000, date: day("2026-12-01") }),
				event({ amount: -2000, date: day("2026-12-10") }),
				event({ amount: -4000, date: day("2026-12-10"), status: "CONFIRMED" }),
				event({ amount: -8000, status: "SKIPPED" }),
			],
		})
		expect(result.bills).toBe(3000)
		expect(result.billItems[0]?.overdue).toBe(true)
	})

	it("desconta parcelas de dívida da janela e a reserva de segurança", () => {
		const result = calculate({
			installments: [
				{ creditor: "Banco", amount: 30000, dueDate: day("2026-12-28") },
				{ creditor: "Banco", amount: 30000, dueDate: day("2027-01-28") },
			],
			safetyBuffer: 50000,
		})
		expect(result.debtInstallments).toBe(30000)
		expect(result.available).toBe(420000)
	})

	it("reserva o aporte do mês do plano que ainda não foi lançado", () => {
		const result = calculate({ plans: [plan()] })
		expect(result.planContributions).toBe(100000)
		expect(result.available).toBe(400000)
	})

	it("não conta duas vezes o aporte já agendado", () => {
		const result = calculate({
			plans: [plan()],
			events: [
				salary,
				event({
					type: "TRANSFER",
					amount: -100000,
					destinationAccountId: "broker",
					date: day("2026-12-20"),
				}),
			],
		})
		expect(result.scheduledInvestments).toBe(100000)
		expect(result.planContributions).toBe(0)
		expect(result.available).toBe(400000)
	})

	it("reserva só o que falta quando parte do aporte já foi feita", () => {
		const result = calculate({
			plans: [plan()],
			events: [
				salary,
				event({
					type: "TRANSFER",
					status: "CONFIRMED",
					amount: -40000,
					destinationAccountId: "broker",
					date: day("2026-12-05"),
				}),
			],
		})
		expect(result.scheduledInvestments).toBe(0)
		expect(result.planContributions).toBe(60000)
	})

	it("inclui o aporte do mês seguinte quando ele vence antes do salário", () => {
		expect(
			calculate({ plans: [plan({ dayOfExecution: 2 })] }).planContributions,
		).toBe(200000)
	})

	it("ignora plano pausado, concluído ou que ainda não começou", () => {
		const result = calculate({
			plans: [
				plan({ isActive: false }),
				plan({ goalReached: true }),
				plan({ startDate: day("2027-03-01") }),
			],
		})
		expect(result.planContributions).toBe(0)
	})

	it("nunca soma saldo investido nem resgate planejado", () => {
		const result = calculate({
			events: [
				salary,
				event({
					type: "TRANSFER",
					amount: -90000,
					accountId: "broker",
					destinationAccountId: "bank",
				}),
			],
		})
		expect(result.available).toBe(500000)
		expect(result.ignoredRedemptions).toBe(90000)
	})

	it("informa quanto falta e o que dá para adiar", () => {
		const result = calculate({
			cashBalance: 10000,
			events: [salary, event({ amount: -30000, priority: "OPTIONAL" })],
		})
		expect(result.available).toBe(-20000)
		expect(result.perDay).toBe(0)
		expect(result.perWeek).toBe(0)
		expect(result.postponable).toHaveLength(1)
	})

	it("usa o fim do mês quando não há receita futura lançada", () => {
		const result = calculate({
			events: [event({ amount: -10000, date: day("2026-12-31") })],
		})
		expect(result.horizonSource).toBe("END_OF_MONTH")
		expect(result.days).toBe(22)
		expect(result.bills).toBe(10000)
	})

	it("não soma salário atrasado, mas avisa", () => {
		const result = calculate({
			events: [salary, { ...salary, date: day("2026-12-05") }],
		})
		expect(result.available).toBe(500000)
		expect(result.unconfirmedIncomes).toHaveLength(1)
	})
})
