import { describe, expect, it } from "vitest"

import {
	planExpenseEntries,
	type PlannedExpenseContext,
	type PlannedExpenseRequest,
} from "./planned-expenses"

const context: PlannedExpenseContext = {
	today: new Date("2026-12-10T00:00:00Z"),
	categories: [
		{ id: "tithe", name: "Dízimo", groupId: "giving", groupType: "ESSENTIAL" },
		{ id: "phone", name: "Telefone", groupId: "home", groupType: "ESSENTIAL" },
		{ id: "debt", name: "Dívida Impostos", groupId: "debts", groupType: "ESSENTIAL" },
		{ id: "salary", name: "Salário", groupId: "income", groupType: "INCOME" },
	],
	existing: [],
}

const phone: PlannedExpenseRequest = {
	categoryName: "Telefone",
	amountCents: 10000,
	date: "2026-12-15",
}

describe("planExpenseEntries", () => {
	it("monta a despesa negativa, ignorando acento e caixa no nome", () => {
		const plan = planExpenseEntries(
			[{ categoryName: "dizimo", amountCents: 140000, date: "2026-12-20" }],
			context,
		)
		expect(plan.rejected).toEqual([])
		expect(plan.toCreate).toEqual([
			{
				categoryId: "tithe",
				description: "Dízimo",
				amount: -140000,
				date: new Date("2026-12-20T12:00:00Z"),
			},
		])
	})

	it("recusa categoria inexistente, de receita ou de dívida", () => {
		const plan = planExpenseEntries(
			["Academia", "Salário", "Dívida Impostos"].map((categoryName) => ({
				...phone,
				categoryName,
			})),
			context,
		)
		expect(plan.toCreate).toEqual([])
		expect(plan.rejected).toHaveLength(3)
		expect(plan.rejected[2]?.reason).toMatch(/Dívidas/)
	})

	it("recusa data impossível ou fora do intervalo e valor inválido", () => {
		const plan = planExpenseEntries(
			[
				{ ...phone, date: "2027-02-31" },
				{ ...phone, date: "15/12/2026" },
				{ ...phone, date: "2020-01-01" },
				{ ...phone, amountCents: 0 },
				{ ...phone, amountCents: 10.5 },
			],
			context,
		)
		expect(plan.toCreate).toEqual([])
		expect(plan.rejected).toHaveLength(5)
	})

	it("não duplica o que já existe no mês nem dentro do mesmo pedido", () => {
		const repeated = planExpenseEntries([phone, phone], context)
		expect(repeated.toCreate).toHaveLength(1)

		const existing = planExpenseEntries([phone], {
			...context,
			existing: [
				{
					categoryId: "phone",
					amount: -10000,
					date: new Date("2026-12-02T03:00:00Z"),
				},
			],
		})
		expect(existing.toCreate).toEqual([])
		expect(existing.rejected[0]?.reason).toMatch(/já existe/)
	})
})
