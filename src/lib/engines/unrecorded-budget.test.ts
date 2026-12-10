import { describe, expect, it } from "vitest"

import {
	findUnrecordedBudget,
	type UnrecordedBudgetInput,
} from "./unrecorded-budget"

const card = {
	categoryId: "card",
	categoryName: "Fatura do cartão",
	groupType: "ESSENTIAL" as const,
	amount: 300000,
}

function find(overrides: Partial<UnrecordedBudgetInput> = {}) {
	return findUnrecordedBudget({
		budgetItems: [card],
		events: [],
		installments: [],
		...overrides,
	})
}

describe("findUnrecordedBudget", () => {
	it("aponta despesa orçada sem nenhum lançamento", () => {
		expect(find()).toEqual([
			{ categoryName: "Fatura do cartão", amount: 300000 },
		])
	})

	it("ignora categoria já lançada, planejada ou confirmada", () => {
		expect(find({ events: [{ categoryId: "card", status: "PLANNED" }] })).toEqual(
			[],
		)
		expect(
			find({ events: [{ categoryId: "card", status: "CONFIRMED" }] }),
		).toEqual([])
	})

	it("não considera lançamento ignorado", () => {
		expect(
			find({ events: [{ categoryId: "card", status: "SKIPPED" }] }),
		).toHaveLength(1)
	})

	it("não repete o que já é descontado como parcela de dívida", () => {
		expect(
			find({ installments: [{ categoryId: "card", amount: 100000 }] })[0]
				?.amount,
		).toBe(200000)
		expect(
			find({ installments: [{ categoryId: "card", amount: 300000 }] }),
		).toEqual([])
	})

	it("deixa receitas e investimentos de fora", () => {
		expect(
			find({
				budgetItems: [
					{ ...card, groupType: "INCOME" },
					{ ...card, groupType: "INVESTMENT" },
				],
			}),
		).toEqual([])
	})
})
