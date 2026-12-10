import type { Cents } from "@/types/finance"

export type BudgetGroupType =
	"INCOME" | "ESSENTIAL" | "LIFESTYLE" | "INVESTMENT"

export type BudgetOutgoingType = Exclude<BudgetGroupType, "INCOME">

const outgoingTypes: BudgetOutgoingType[] = [
	"ESSENTIAL",
	"LIFESTYLE",
	"INVESTMENT",
]

export interface BudgetReportInput {
	items: Array<{
		categoryId: string
		categoryName: string
		groupName: string
		groupType: BudgetGroupType
		amount: Cents
	}>
	events: Array<{
		categoryId: string | null
		amount: Cents
		status: "CONFIRMED" | "PLANNED" | "SKIPPED"
		categoryName?: string
		groupName?: string
		groupType?: BudgetGroupType
	}>
}

export interface BudgetReportItem {
	categoryId: string
	categoryName: string
	budgeted: Cents
	actual: Cents
	/** Planejado (ainda não confirmado) já comprometido no mês. */
	committed: Cents
	/** Disponível para gastar: orçado - realizado - comprometido. */
	available: Cents
	difference: Cents
	executionPercent: number
}

export interface BudgetReportGroup {
	name: string
	type: BudgetGroupType
	items: BudgetReportItem[]
	budgeted: Cents
	actual: Cents
	committed: Cents
}

export interface BudgetReport {
	groups: BudgetReportGroup[]
	income: { budgeted: Cents; actual: Cents }
	outgoing: { budgeted: Cents; actual: Cents }
	planAdjustment: BudgetPlanAdjustment | null
	allocation: Record<
		Exclude<BudgetGroupType, "INCOME">,
		{ target: number; budgeted: number; actual: number }
	>
	distribution: Record<
		Exclude<BudgetGroupType, "INCOME">,
		{ budgeted: number; actual: number }
	>
}

export interface BudgetPlanAdjustment {
	shortfall: Cents
	reductions: Record<BudgetOutgoingType, Cents>
}

export interface BudgetInsight {
	tone: "success" | "warning" | "danger"
	message: string
}

export function calculateBudgetPlanAdjustment(
	incomeBudgeted: Cents,
	outgoingByType: Record<BudgetOutgoingType, Cents>,
): BudgetPlanAdjustment | null {
	const outgoingBudgeted = outgoingTypes.reduce(
		(total, type) => total + outgoingByType[type],
		0,
	)
	if (outgoingBudgeted <= incomeBudgeted) return null

	const shortfall = outgoingBudgeted - incomeBudgeted
	let allocatedReduction = 0
	const reductions = {} as Record<BudgetOutgoingType, Cents>

	for (const [index, type] of outgoingTypes.entries()) {
		const reduction =
			index === outgoingTypes.length - 1
				? shortfall - allocatedReduction
				: Math.floor((shortfall * outgoingByType[type]) / outgoingBudgeted)
		reductions[type] = reduction
		allocatedReduction += reduction
	}

	return { shortfall, reductions }
}

export interface BudgetPlanSummary {
	income: Cents
	outgoing: Cents
	/** Receitas menos saídas orçadas; negativo quando faltam recursos. */
	surplus: Cents
	/** Sobra como percentual das receitas (0 quando não há receitas). */
	surplusPercent: number
	byType: Record<BudgetOutgoingType, { amount: Cents; percentOfIncome: number }>
}

export function buildBudgetPlanSummary(
	incomeBudgeted: Cents,
	outgoingByType: Record<BudgetOutgoingType, Cents>,
): BudgetPlanSummary {
	const percentOfIncome = (amount: Cents) =>
		incomeBudgeted > 0 ? (amount / incomeBudgeted) * 100 : 0
	const outgoing = outgoingTypes.reduce(
		(total, type) => total + outgoingByType[type],
		0,
	)
	const surplus = incomeBudgeted - outgoing
	const byType = {} as BudgetPlanSummary["byType"]
	for (const type of outgoingTypes) {
		byType[type] = {
			amount: outgoingByType[type],
			percentOfIncome: percentOfIncome(outgoingByType[type]),
		}
	}
	return {
		income: incomeBudgeted,
		outgoing,
		surplus,
		surplusPercent: percentOfIncome(surplus),
		byType,
	}
}

/**
 * Quanto uma categoria pesa no orçamento quando tem parcela de dívida no mês.
 * A parcela faz parte do valor orçado, não é somada por cima: vale o maior dos
 * dois, para não contar em dobro o que a pessoa já orçou.
 */
export function budgetedWithInstallments(
	budgeted: Cents,
	installments: Cents,
): Cents {
	return Math.max(budgeted, installments)
}

/** Aplica as parcelas do mês (já somadas por categoria) aos itens orçados. */
export function applyDebtInstallments(
	items: BudgetReportInput["items"],
	installments: BudgetReportInput["items"],
): BudgetReportInput["items"] {
	const byCategory = new Map(items.map((item) => [item.categoryId, item]))
	for (const installment of installments) {
		byCategory.set(installment.categoryId, {
			...installment,
			amount: budgetedWithInstallments(
				byCategory.get(installment.categoryId)?.amount ?? 0,
				installment.amount,
			),
		})
	}
	return Array.from(byCategory.values())
}

export function buildBudgetReport(input: BudgetReportInput): BudgetReport {
	const actualByCategory = new Map<string, Cents>()
	const committedByCategory = new Map<string, Cents>()
	const eventCategories = new Map<
		string,
		{ categoryName: string; groupName: string; groupType: BudgetGroupType }
	>()
	for (const event of input.events) {
		if (!event.categoryId) continue
		if (event.categoryName && event.groupName && event.groupType) {
			eventCategories.set(event.categoryId, {
				categoryName: event.categoryName,
				groupName: event.groupName,
				groupType: event.groupType,
			})
		}
		if (event.status === "CONFIRMED") {
			actualByCategory.set(
				event.categoryId,
				(actualByCategory.get(event.categoryId) ?? 0) + Math.abs(event.amount),
			)
		} else if (event.status === "PLANNED") {
			committedByCategory.set(
				event.categoryId,
				(committedByCategory.get(event.categoryId) ?? 0) + Math.abs(event.amount),
			)
		}
	}

	const groups = new Map<string, BudgetReportGroup>()
	for (const item of input.items) {
		const key = `${item.groupType}:${item.groupName}`
		const actual = actualByCategory.get(item.categoryId) ?? 0
		const committed = committedByCategory.get(item.categoryId) ?? 0
		const reportItem: BudgetReportItem = {
			categoryId: item.categoryId,
			categoryName: item.categoryName,
			budgeted: item.amount,
			actual,
			committed,
			available: item.amount - actual - committed,
			difference: item.amount - actual,
			executionPercent: item.amount > 0 ? (actual / item.amount) * 100 : 0,
		}
		const group = groups.get(key) ?? {
			name: item.groupName,
			type: item.groupType,
			items: [],
			budgeted: 0,
			actual: 0,
			committed: 0,
		}
		group.items.push(reportItem)
		group.budgeted += item.amount
		group.actual += actual
		group.committed += committed
		groups.set(key, group)
	}
	const budgetedCategoryIds = new Set(
		input.items.map((item) => item.categoryId),
	)
	for (const [categoryId, actual] of actualByCategory) {
		if (budgetedCategoryIds.has(categoryId)) continue
		const category = eventCategories.get(categoryId)
		if (!category) continue
		const committed = committedByCategory.get(categoryId) ?? 0
		const key = `${category.groupType}:${category.groupName}`
		const group = groups.get(key) ?? {
			name: category.groupName,
			type: category.groupType,
			items: [],
			budgeted: 0,
			actual: 0,
			committed: 0,
		}
		group.items.push({
			categoryId,
			categoryName: category.categoryName,
			budgeted: 0,
			actual,
			committed,
			available: -(actual + committed),
			difference: -actual,
			executionPercent: 0,
		})
		group.actual += actual
		group.committed += committed
		groups.set(key, group)
	}
	for (const [categoryId, committed] of committedByCategory) {
		if (budgetedCategoryIds.has(categoryId) || actualByCategory.has(categoryId)) {
			continue
		}
		const category = eventCategories.get(categoryId)
		if (!category) continue
		const key = `${category.groupType}:${category.groupName}`
		const group = groups.get(key) ?? {
			name: category.groupName,
			type: category.groupType,
			items: [],
			budgeted: 0,
			actual: 0,
			committed: 0,
		}
		group.items.push({
			categoryId,
			categoryName: category.categoryName,
			budgeted: 0,
			actual: 0,
			committed,
			available: -committed,
			difference: 0,
			executionPercent: 0,
		})
		group.committed += committed
		groups.set(key, group)
	}

	const groupOrder: Record<BudgetGroupType, number> = {
		INCOME: 0,
		ESSENTIAL: 1,
		LIFESTYLE: 2,
		INVESTMENT: 3,
	}
	const reportGroups = Array.from(groups.values())
		.map((group) => ({
			...group,
			items: [...group.items].sort((a, b) =>
				a.categoryName.localeCompare(b.categoryName, "pt-BR"),
			),
		}))
		.sort(
			(a, b) =>
				groupOrder[a.type] - groupOrder[b.type] ||
				a.name.localeCompare(b.name, "pt-BR"),
		)
	const income = reportGroups
		.filter((group) => group.type === "INCOME")
		.reduce(
			(total, group) => ({
				budgeted: total.budgeted + group.budgeted,
				actual: total.actual + group.actual,
			}),
			{ budgeted: 0, actual: 0 },
		)
	const outgoing = reportGroups
		.filter((group) => group.type !== "INCOME")
		.reduce(
			(total, group) => ({
				budgeted: total.budgeted + group.budgeted,
				actual: total.actual + group.actual,
			}),
			{ budgeted: 0, actual: 0 },
		)
	const outgoingByType = outgoingTypes.reduce(
		(result, type) => {
			result[type] = reportGroups
				.filter((group) => group.type === type)
				.reduce((total, group) => total + group.budgeted, 0)
			return result
		},
		{} as Record<BudgetOutgoingType, Cents>,
	)
	const planAdjustment = calculateBudgetPlanAdjustment(
		income.budgeted,
		outgoingByType,
	)
	const distribution = (
		["ESSENTIAL", "LIFESTYLE", "INVESTMENT"] as const
	).reduce(
		(result, type) => {
			const total = reportGroups
				.filter((group) => group.type === type)
				.reduce(
					(sum, group) => ({
						budgeted: sum.budgeted + group.budgeted,
						actual: sum.actual + group.actual,
					}),
					{ budgeted: 0, actual: 0 },
				)
			result[type] = {
				budgeted:
					outgoing.budgeted > 0
						? (total.budgeted / outgoing.budgeted) * 100
						: 0,
				actual:
					outgoing.actual > 0 ? (total.actual / outgoing.actual) * 100 : 0,
			}
			return result
		},
		{} as BudgetReport["distribution"],
	)
	const allocationTargets = {
		ESSENTIAL: 50,
		LIFESTYLE: 30,
		INVESTMENT: 20,
	} as const
	const allocation = (["ESSENTIAL", "LIFESTYLE", "INVESTMENT"] as const).reduce(
		(result, type) => {
			const total = reportGroups
				.filter((group) => group.type === type)
				.reduce(
					(sum, group) => ({
						budgeted: sum.budgeted + group.budgeted,
						actual: sum.actual + group.actual,
					}),
					{ budgeted: 0, actual: 0 },
				)
			result[type] = {
				target: allocationTargets[type],
				budgeted:
					income.budgeted > 0 ? (total.budgeted / income.budgeted) * 100 : 0,
				actual: income.actual > 0 ? (total.actual / income.actual) * 100 : 0,
			}
			return result
		},
		{} as BudgetReport["allocation"],
	)

	return {
		groups: reportGroups,
		income,
		outgoing,
		planAdjustment,
		allocation,
		distribution,
	}
}

export function buildBudgetInsight(report: BudgetReport): BudgetInsight {
	const exceededAllocation = (
		["ESSENTIAL", "LIFESTYLE", "INVESTMENT"] as const
	).find(
		(type) => report.allocation[type].actual > report.allocation[type].target,
	)
	if (exceededAllocation) {
		const labels = {
			ESSENTIAL: "Essencial",
			LIFESTYLE: "Estilo de vida",
			INVESTMENT: "Investimentos",
		}
		const allocation = report.allocation[exceededAllocation]
		return {
			tone: "warning",
			message: `${labels[exceededAllocation]} já representa ${allocation.actual.toFixed(1)}% das entradas realizadas. A meta é até ${allocation.target}%.`,
		}
	}

	if (report.outgoing.actual > report.outgoing.budgeted) {
		return {
			tone: "danger",
			message:
				"As saídas realizadas ultrapassaram o orçamento. Revise os grupos com maior diferença para ajustar o restante do mês.",
		}
	}

	if (
		report.income.budgeted > 0 &&
		report.income.actual < report.income.budgeted
	) {
		return {
			tone: "warning",
			message:
				"As receitas realizadas ainda estão abaixo do planejado. Evite antecipar gastos até confirmar as próximas entradas.",
		}
	}

	return {
		tone: "success",
		message:
			"O mês está dentro do orçamento até agora. Mantenha o ritmo e acompanhe os próximos eventos planejados.",
	}
}
