"use client"

import { useEffect, useMemo, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Button, Input, Spinner, useDisclosure } from "@nextui-org/react"
import { Copy, Save } from "lucide-react"
import { toast } from "react-toastify"
import {
	createBudget,
	getBudget,
	getBudgetReport,
	saveBudgetItems,
	type BudgetWithItems,
} from "@/features/budgets"
import type { CategoryWithGroup } from "@/features/categories"
import { PageHeader } from "@/components/ui"
import { queryKeys, unwrap, useCategories } from "@/lib/queries"

import {
	budgetedWithInstallments,
	buildBudgetPlanSummary,
} from "@/lib/engines/budget-report"
import { centsToDollars } from "@/types/finance"
import { BudgetCreateModal } from "./budget-create-modal"
import { BudgetSummary } from "./budget-summary"
import {
	amountInputToCents,
	budgetTypes,
	BudgetTypeSection,
} from "./budget-type-section"

export function BudgetsContent() {
	const now = new Date()
	const [year, setYear] = useState(now.getFullYear())
	const [month, setMonth] = useState(now.getMonth() + 1)
	const queryClient = useQueryClient()
	const [values, setValues] = useState<Record<string, string>>({})
	const [saving, setSaving] = useState(false)
	const { isOpen, onOpen, onClose } = useDisclosure()

	// Os valores digitados não podem ser sobrescritos por refetch em segundo plano.
	const budgetQuery = useQuery({
		queryKey: queryKeys.budget(year, month),
		queryFn: async () => unwrap(await getBudget(year, month)).budget,
		staleTime: 0,
		refetchOnWindowFocus: false,
	})
	const reportQuery = useQuery({
		queryKey: [...queryKeys.budgetReport(year, month), "with-installments"],
		queryFn: async () => {
			const result = await getBudgetReport(year, month)
			return result.success
				? { report: result.report, installments: result.installments ?? {} }
				: null
		},
		staleTime: 0,
		refetchOnWindowFocus: false,
	})
	const categoriesQuery = useCategories()
	const previousYear = month === 1 ? year - 1 : year
	const previousMonth = month === 1 ? 12 : month - 1
	const previousBudgetQuery = useQuery({
		queryKey: queryKeys.budget(previousYear, previousMonth),
		queryFn: async () =>
			unwrap(await getBudget(previousYear, previousMonth)).budget,
		staleTime: 60 * 1000,
	})
	const previousAmounts = useMemo(
		() =>
			new Map(
				previousBudgetQuery.data?.items.map((item) => [
					item.categoryId,
					item.amount,
				]) ?? [],
			),
		[previousBudgetQuery.data],
	)
	const budget: BudgetWithItems | null = budgetQuery.data ?? null
	const categories: CategoryWithGroup[] = categoriesQuery.data ?? []
	const loading =
		budgetQuery.isPending || reportQuery.isPending || categoriesQuery.isPending
	const usage = useMemo(() => {
		const next = new Map<string, { actual: number; committed: number }>()
		for (const group of reportQuery.data?.report?.groups ?? []) {
			for (const item of group.items) {
				next.set(item.categoryId, {
					actual: item.actual,
					committed: item.committed,
				})
			}
		}
		return next
	}, [reportQuery.data])

	useEffect(() => {
		if (!budgetQuery.isSuccess) return
		setValues(
			Object.fromEntries(
				budgetQuery.data?.items.map((item) => [
					item.categoryId,
					centsToDollars(item.amount).toFixed(2),
				]) ?? [],
			),
		)
	}, [budgetQuery.isSuccess, budgetQuery.dataUpdatedAt])

	useEffect(() => {
		if (budgetQuery.isError) toast.error(budgetQuery.error.message)
	}, [budgetQuery.isError, budgetQuery.error])

	const load = () =>
		Promise.all([
			queryClient.invalidateQueries({ queryKey: ["budget"] }),
			queryClient.invalidateQueries({ queryKey: ["budget-report"] }),
			queryClient.invalidateQueries({ queryKey: queryKeys.dashboard }),
		])

	const create = async (copyPrevious: boolean) => {
		setSaving(true)
		const result = await createBudget(year, month, copyPrevious)
		if (result.success) {
			onClose()
			toast.success("Orçamento criado")
			await load()
		} else {
			toast.error(result.error)
		}
		setSaving(false)
	}

	const save = async () => {
		if (!budget) return
		setSaving(true)
		const result = await saveBudgetItems(
			budget.id,
			categories.map((category) => ({
				categoryId: category.id,
				amount: Number((values[category.id] ?? "").replace(",", ".")),
			})),
		)
		if (result.success) {
			toast.success("Orçamento atualizado")
			await load()
		} else {
			toast.error(result.error)
		}
		setSaving(false)
	}

	// Só preenche os campos: nada é gravado até a pessoa salvar. Categorias sem
	// valor no mês anterior mantêm o que já está digitado.
	const copyPreviousMonth = () => {
		setValues((current) => ({
			...current,
			...Object.fromEntries(
				Array.from(previousAmounts, ([categoryId, amount]) => [
					categoryId,
					centsToDollars(amount).toFixed(2),
				]),
			),
		}))
		toast.info("Valores do mês anterior copiados. Revise e salve o orçamento.")
	}

	const monthLabel = new Date(year, month - 1).toLocaleDateString("pt-BR", {
		month: "long",
		year: "numeric",
	})
	const installments = reportQuery.data?.installments ?? {}
	const typeTotals = budgetTypes.reduce(
		(totals, type) => {
			totals[type] = categories
				.filter((category) => category.categoryGroup.type === type)
				.reduce(
					(total, category) =>
						total +
						budgetedWithInstallments(
							amountInputToCents(values[category.id] ?? ""),
							installments[category.id] ?? 0,
						),
					0,
				)
			return totals
		},
		{} as Record<(typeof budgetTypes)[number], number>,
	)
	const planSummary = buildBudgetPlanSummary(typeTotals.INCOME, {
		ESSENTIAL: typeTotals.ESSENTIAL,
		LIFESTYLE: typeTotals.LIFESTYLE,
		INVESTMENT: typeTotals.INVESTMENT,
	})

	const header = (
		<PageHeader
			title="Orçamentos"
			subtitle="Defina os valores planejados por categoria"
			action={
				<Input
					type="month"
					label="Mês do orçamento"
					value={`${year}-${String(month).padStart(2, "0")}`}
					onValueChange={(value) => {
						const [nextYear, nextMonth] = value.split("-").map(Number)
						setYear(nextYear)
						setMonth(nextMonth)
					}}
					className="w-44 sm:w-56"
				/>
			}
		/>
	)

	if (loading) {
		return (
			<>
				{header}
				<div className="flex min-h-64 items-center justify-center">
					<Spinner label="Carregando orçamento..." />
				</div>
			</>
		)
	}

	return (
		<>
			{header}

			{!budget ? (
				<div className="modern-card p-8 text-center">
					<p className="text-slate-500">
						Nenhum orçamento criado para {monthLabel}.
					</p>
					<Button className="mt-4" color="primary" onPress={onOpen}>
						Criar orçamento
					</Button>
				</div>
			) : (
				<div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start">
					<div className="space-y-6">
						{budgetTypes.map((type) => {
							const categoriesByType = categories.filter(
								(category) => category.categoryGroup.type === type,
							)
							if (!categoriesByType.length) return null
							return (
								<BudgetTypeSection
									key={type}
									type={type}
									categories={categoriesByType}
									values={values}
									total={typeTotals[type]}
									incomeTotal={typeTotals.INCOME}
									usage={usage}
									installments={installments}
									previousAmounts={previousAmounts}
									onValueChange={(categoryId, value) =>
										setValues((current) => ({
											...current,
											[categoryId]: value,
										}))
									}
								/>
							)
						})}
					</div>

					{/* top-20 fica abaixo do header fixo; a folga inferior evita o botão do assistente. */}
					<aside className="flex flex-col gap-4 lg:sticky lg:top-20 lg:max-h-[calc(100vh-11rem)]">
						<div className="lg:min-h-0 lg:overflow-y-auto">
							<BudgetSummary summary={planSummary} />
						</div>
						<Button
							variant="bordered"
							className="shrink-0 self-end lg:w-full"
							startContent={<Copy className="h-4 w-4" />}
							isDisabled={previousAmounts.size === 0 || saving}
							onPress={copyPreviousMonth}
						>
							Copiar mês anterior
						</Button>
						<Button
							color="primary"
							className="shrink-0 self-end lg:w-full"
							startContent={<Save className="h-4 w-4" />}
							isLoading={saving}
							onPress={save}
						>
							Salvar orçamento
						</Button>
					</aside>
				</div>
			)}

			<BudgetCreateModal
				isOpen={isOpen}
				isSaving={saving}
				monthLabel={monthLabel}
				onClose={onClose}
				onCreate={create}
			/>
		</>
	)
}
