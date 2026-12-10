import { describe, expect, it } from "vitest"

import {
	planExpenseEntries,
	type ExistingExpense,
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

	it("não repete a mesma despesa dentro do pedido", () => {
		expect(planExpenseEntries([phone, phone], context).toCreate).toHaveLength(1)
	})

	it("não confunde categorias diferentes com o mesmo valor no pedido", () => {
		const plan = planExpenseEntries(
			[phone, { ...phone, categoryName: "Dízimo" }],
			context,
		)
		expect(plan.toCreate).toHaveLength(2)
	})
})

describe("lançamentos parecidos", () => {
	const existing = (overrides: Partial<ExistingExpense> = {}) => ({
		...context,
		existing: [
			{
				categoryId: "tithe",
				description: "Dízimo",
				amount: -100000,
				date: new Date("2026-12-13T03:00:00Z"),
				status: "PLANNED" as const,
				...overrides,
			},
		],
	})
	const tithe: PlannedExpenseRequest = {
		categoryName: "Dízimo",
		amountCents: 140000,
		date: "2026-12-13",
	}

	it("pede confirmação na mesma categoria no mês, mesmo com outro valor", () => {
		const plan = planExpenseEntries([tithe], existing())
		expect(plan.toCreate).toEqual([])
		expect(plan.needsConfirmation[0]?.similar[0]?.amount).toBe(-100000)
	})

	it("pega valor e data próximos com nome parecido em outra categoria", () => {
		const plan = planExpenseEntries(
			[{ ...phone, description: "Cartão Bradesco Igor", amountCents: 300000 }],
			existing({
				categoryId: null,
				description: "Cartão bradesco",
				amount: -304204,
				date: new Date("2026-12-14T03:00:00Z"),
			}),
		)
		expect(plan.needsConfirmation).toHaveLength(1)
	})

	it("pega valor idêntico em data próxima, mesmo com outro nome", () => {
		const plan = planExpenseEntries(
			[phone],
			existing({ description: "Conta", amount: -10000 }),
		)
		expect(plan.needsConfirmation).toHaveLength(1)
	})

	it("ignora o que é de outro mês, de outro assunto ou foi pulado", () => {
		for (const overrides of [
			{ date: new Date("2026-11-13T03:00:00Z") },
			{ status: "SKIPPED" as const },
		]) {
			expect(
				planExpenseEntries([tithe], existing(overrides)).toCreate,
			).toHaveLength(1)
		}
		expect(planExpenseEntries([phone], existing()).toCreate).toHaveLength(1)
	})

	it("cria mesmo assim quando a pessoa confirma", () => {
		const plan = planExpenseEntries(
			[{ ...tithe, allowSimilar: true }],
			existing(),
		)
		expect(plan.toCreate).toHaveLength(1)
	})
})
