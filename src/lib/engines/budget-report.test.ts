import { describe, expect, it } from "vitest"
import {
	applyDebtInstallments,
	buildBudgetInsight,
	buildBudgetPlanSummary,
	buildBudgetReport,
	calculateBudgetPlanAdjustment,
} from "./budget-report"

describe("buildBudgetReport", () => {
	it("consolida apenas eventos confirmados e calcula a distribuicao das saidas", () => {
		const result = buildBudgetReport({
			items: [
				{
					categoryId: "salary",
					categoryName: "Salario",
					groupName: "Renda fixa",
					groupType: "INCOME",
					amount: 500000,
				},
				{
					categoryId: "rent",
					categoryName: "Aluguel",
					groupName: "Moradia",
					groupType: "ESSENTIAL",
					amount: 200000,
				},
				{
					categoryId: "leisure",
					categoryName: "Cinema",
					groupName: "Lazer",
					groupType: "LIFESTYLE",
					amount: 100000,
				},
				{
					categoryId: "invest",
					categoryName: "Aporte",
					groupName: "Metas",
					groupType: "INVESTMENT",
					amount: 100000,
				},
			],
			events: [
				{ categoryId: "salary", amount: 500000, status: "CONFIRMED" },
				{ categoryId: "rent", amount: -150000, status: "CONFIRMED" },
				{ categoryId: "leisure", amount: -100000, status: "PLANNED" },
				{ categoryId: "invest", amount: -100000, status: "CONFIRMED" },
				{
					categoryId: "extra",
					amount: -50000,
					status: "CONFIRMED",
					categoryName: "Remédio",
					groupName: "Saúde",
					groupType: "ESSENTIAL",
				},
			],
		})

		expect(result.income).toEqual({ budgeted: 500000, actual: 500000 })
		expect(result.outgoing).toEqual({ budgeted: 400000, actual: 300000 })
		expect(result.groups.map((group) => group.type)).toEqual([
			"INCOME",
			"ESSENTIAL",
			"ESSENTIAL",
			"LIFESTYLE",
			"INVESTMENT",
		])
		expect(result.distribution.ESSENTIAL).toEqual({
			budgeted: 50,
			actual: expect.closeTo(66.66666666666666),
		})
		expect(result.distribution.LIFESTYLE).toEqual({ budgeted: 25, actual: 0 })
		expect(result.distribution.INVESTMENT).toEqual({
			budgeted: 25,
			actual: expect.closeTo(33.33333333333333),
		})
		expect(result.allocation.ESSENTIAL).toEqual({
			target: 50,
			budgeted: 40,
			actual: 40,
		})
		expect(result.allocation.LIFESTYLE).toEqual({
			target: 30,
			budgeted: 20,
			actual: 0,
		})
		expect(result.allocation.INVESTMENT).toEqual({
			target: 20,
			budgeted: 20,
			actual: 20,
		})
		expect(buildBudgetInsight(result)).toMatchObject({ tone: "success" })
	})

	it("expoe comprometido e disponivel por categoria", () => {
		const result = buildBudgetReport({
			items: [
				{
					categoryId: "rent",
					categoryName: "Aluguel",
					groupName: "Moradia",
					groupType: "ESSENTIAL",
					amount: 200000,
				},
			],
			events: [
				{ categoryId: "rent", amount: -80000, status: "CONFIRMED" },
				{ categoryId: "rent", amount: -50000, status: "PLANNED" },
				{
					categoryId: "food",
					amount: -30000,
					status: "PLANNED",
					categoryName: "Mercado",
					groupName: "Alimentacao",
					groupType: "ESSENTIAL",
				},
			],
		})

		const rentGroup = result.groups.find((group) => group.name === "Moradia")!
		expect(rentGroup.items[0]).toMatchObject({
			budgeted: 200000,
			actual: 80000,
			committed: 50000,
			available: 70000,
			difference: 120000,
		})

		const foodGroup = result.groups.find(
			(group) => group.name === "Alimentacao",
		)!
		expect(foodGroup.committed).toBe(30000)
		expect(foodGroup.items[0]).toMatchObject({
			budgeted: 0,
			actual: 0,
			committed: 30000,
			available: -30000,
		})
	})

	it("recomenda reducoes proporcionais quando as saidas superam as entradas", () => {
		expect(
			calculateBudgetPlanAdjustment(100000, {
				ESSENTIAL: 60000,
				LIFESTYLE: 40000,
				INVESTMENT: 30000,
			}),
		).toEqual({
			shortfall: 30000,
			reductions: {
				ESSENTIAL: 13846,
				LIFESTYLE: 9230,
				INVESTMENT: 6924,
			},
		})
	})
})

describe("buildBudgetPlanSummary", () => {
	it("calcula a possivel sobra e o peso de cada tipo sobre as receitas", () => {
		expect(
			buildBudgetPlanSummary(500000, {
				ESSENTIAL: 250000,
				LIFESTYLE: 100000,
				INVESTMENT: 50000,
			}),
		).toEqual({
			income: 500000,
			outgoing: 400000,
			surplus: 100000,
			surplusPercent: 20,
			byType: {
				ESSENTIAL: { amount: 250000, percentOfIncome: 50 },
				LIFESTYLE: { amount: 100000, percentOfIncome: 20 },
				INVESTMENT: { amount: 50000, percentOfIncome: 10 },
			},
		})
	})

	it("retorna sobra negativa quando as saidas superam as receitas", () => {
		const result = buildBudgetPlanSummary(100000, {
			ESSENTIAL: 80000,
			LIFESTYLE: 40000,
			INVESTMENT: 0,
		})
		expect(result.surplus).toBe(-20000)
		expect(result.surplusPercent).toBe(-20)
	})

	it("evita divisao por zero sem receitas", () => {
		const result = buildBudgetPlanSummary(0, {
			ESSENTIAL: 1000,
			LIFESTYLE: 0,
			INVESTMENT: 0,
		})
		expect(result.surplus).toBe(-1000)
		expect(result.surplusPercent).toBe(0)
		expect(result.byType.ESSENTIAL.percentOfIncome).toBe(0)
	})
})

describe("applyDebtInstallments", () => {
	const item = (categoryId: string, amount: number) => ({
		categoryId,
		categoryName: categoryId,
		groupName: "Dívidas",
		groupType: "ESSENTIAL" as const,
		amount,
	})

	it("não soma a parcela por cima do que já foi orçado", () => {
		expect(
			applyDebtInstallments([item("tax", 50000)], [item("tax", 49593)]),
		).toEqual([item("tax", 50000)])
	})

	it("usa a parcela quando ela passa do orçado ou não há orçamento", () => {
		expect(
			applyDebtInstallments(
				[item("tax", 10000)],
				[item("tax", 49593), item("loan", 80000)],
			),
		).toEqual([item("tax", 49593), item("loan", 80000)])
	})
})
