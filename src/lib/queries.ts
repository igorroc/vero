import { useQuery, type QueryClient } from "@tanstack/react-query"
import { getAccountBalances, type AccountWithBalance } from "@/features/accounts"
import { getCategories, getCategoryGroups } from "@/features/categories"
import { getDebt, getDebts } from "@/features/debts"
import { getInvestmentPlans } from "@/features/investments"

/** Chaves de cache compartilhadas: prefixos permitem invalidar por assunto. */
export const queryKeys = {
	events: ["events"] as const,
	accountBalances: ["account-balances"] as const,
	categories: ["categories"] as const,
	categoryGroups: ["category-groups"] as const,
	debts: ["debts"] as const,
	debt: (id: string) => ["debts", "detail", id] as const,
	investmentPlans: ["investment-plans"] as const,
	budget: (year: number, month: number) => ["budget", year, month] as const,
	budgetReport: (year: number, month: number) =>
		["budget-report", year, month] as const,
	cashflow: (days: number) => ["cashflow", days] as const,
	accountStatement: (accountId: string) =>
		["account-statement", accountId] as const,
	spendingByCategory: (year: number, month: number) =>
		["spending-by-category", year, month] as const,
	dashboard: ["dashboard"] as const,
}

export const QUERY_STALE_TIME = 5 * 60 * 1000

/** Converte o resultado `{ success }` das server actions em dados ou erro. */
export function unwrap<T extends { success: boolean }>(
	result: T,
): Extract<T, { success: true }> {
	if (!result.success) {
		const error = (result as { error?: string }).error
		throw new Error(error ?? "Não foi possível carregar os dados")
	}
	return result as Extract<T, { success: true }>
}

export function useAccountBalances(initialData?: AccountWithBalance[]) {
	return useQuery({
		queryKey: queryKeys.accountBalances,
		queryFn: async () => unwrap(await getAccountBalances()).accounts,
		staleTime: QUERY_STALE_TIME,
		initialData,
	})
}

export function useCategories() {
	return useQuery({
		queryKey: queryKeys.categories,
		queryFn: async () => unwrap(await getCategories()).categories,
		staleTime: QUERY_STALE_TIME,
	})
}

export function useCategoryGroups() {
	return useQuery({
		queryKey: queryKeys.categoryGroups,
		queryFn: async () => unwrap(await getCategoryGroups()).groups,
		staleTime: QUERY_STALE_TIME,
	})
}

export function useDebtList(enabled = true) {
	return useQuery({
		queryKey: queryKeys.debts,
		queryFn: async () => unwrap(await getDebts()).debts,
		enabled,
		staleTime: 60 * 1000,
	})
}

export function useDebtView(debtId?: string) {
	return useQuery({
		queryKey: debtId ? queryKeys.debt(debtId) : queryKeys.debts,
		queryFn: async () =>
			debtId
				? [unwrap(await getDebt(debtId)).debt]
				: unwrap(await getDebts()).debts,
		staleTime: 60 * 1000,
	})
}

export function useInvestmentPlans(enabled = true) {
	return useQuery({
		queryKey: queryKeys.investmentPlans,
		queryFn: async () => unwrap(await getInvestmentPlans()).plans,
		enabled,
		staleTime: 60 * 1000,
	})
}

/** Invalida categorias e o que é montado a partir delas. */
export function invalidateCategories(queryClient: QueryClient) {
	return Promise.all(
		[
			queryKeys.categories,
			queryKeys.categoryGroups,
			["budget"],
			["budget-report"],
			["category-history"],
			["spending-by-category"],
		].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
	)
}

/**
 * Invalida tudo que depende de lançamentos e saldos. Chame depois de qualquer
 * mutação financeira para que dashboard, contas, dívidas e investimentos
 * nunca mostrem dados velhos.
 */
export function invalidateFinanceData(
	queryClient: QueryClient,
	options: { events?: boolean } = {},
) {
	const keys = [
		...(options.events === false ? [] : [queryKeys.events]),
		queryKeys.accountBalances,
		queryKeys.debts,
		queryKeys.investmentPlans,
		queryKeys.dashboard,
		["dashboard-data"],
		["budget"],
		["budget-report"],
		["cashflow"],
		["account-statement"],
		["spending-by-category"],
		["category-history"],
	]
	return Promise.all(
		keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })),
	)
}
