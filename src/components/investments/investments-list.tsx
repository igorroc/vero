"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Button, useDisclosure } from "@nextui-org/react"
import {
	getInvestmentPlans,
	createInvestmentPlan,
	deleteInvestmentPlan,
	updateInvestmentPlan,
	getMonthlyInvestmentAmount,
	type CreateInvestmentPlanInput,
} from "@/features/investments"
import {
	getAccountBalances,
	type AccountWithBalance,
} from "@/features/accounts"
import { getNetWorthSummary } from "@/features/goals"
import {
	dateFromInput,
	formatCurrency,
	formatDateInput,
	type NetWorthSummary,
} from "@/types/finance"
import { isValidDayOfExecution } from "@/lib/engines/investment-plan"
import { toast } from "react-toastify"
import { Plus, TrendingUp, PiggyBank, AlertTriangle } from "lucide-react"
import { StatCard } from "@/components/ui/stat-card"
import { InvestmentPlanCard } from "./investment-plan-card"
import { InvestmentPlanDeleteModal } from "./investment-plan-delete-modal"
import { InvestmentsListSkeleton } from "./investments-skeleton"
import {
	InvestmentPlanCreationModal,
	type InvestmentPlanCreationFormData,
} from "./investment-plan-creation-modal"
import type { InvestmentPlanWithAccount } from "./investment-plan-types"
import type { InvestmentPlan } from "@prisma/client"

export function InvestmentsList() {
	const [plans, setPlans] = useState<InvestmentPlanWithAccount[]>([])
	const [accounts, setAccounts] = useState<AccountWithBalance[]>([])
	const [totalBalance, setTotalBalance] = useState<number | null>(null)
	const [goal, setGoal] = useState<NetWorthSummary | null>(null)
	const [planToDelete, setPlanToDelete] =
		useState<InvestmentPlanWithAccount | null>(null)
	const [deleting, setDeleting] = useState(false)
	const [loading, setLoading] = useState(true)
	const [error, setError] = useState<string | null>(null)
	const { isOpen, onOpen, onClose } = useDisclosure()
	const [formLoading, setFormLoading] = useState(false)
	const [formData, setFormData] = useState<InvestmentPlanCreationFormData>({
		accountId: "",
		name: "",
		amount: "",
		frequency: "MONTHLY" as "WEEKLY" | "BIWEEKLY" | "MONTHLY" | "YEARLY",
		dayOfExecution: "1",
		startDate: formatDateInput(new Date()),
		endDate: "",
	})

	useEffect(() => {
		loadData()
	}, [])

	const loadData = async () => {
		setLoading(true)
		setError(null)

		// Load accounts (investment accounts)
		const accountsResult = await getAccountBalances()
		if (accountsResult.success) {
			setTotalBalance(accountsResult.totalBalance)
			setAccounts(
				accountsResult.accounts.filter((a) => a.type === "INVESTMENT"),
			)
			if (
				accountsResult.accounts.filter((a) => a.type === "INVESTMENT").length >
					0 &&
				!formData.accountId
			) {
				setFormData((prev) => ({
					...prev,
					accountId: accountsResult.accounts.filter(
						(a) => a.type === "INVESTMENT",
					)[0].id,
				}))
			}
		}

		// Load net worth goal (optional): used for warnings and the summary card
		const goalResult = await getNetWorthSummary()
		setGoal(goalResult.success ? goalResult.summary : null)

		// Load plans
		const plansResult = await getInvestmentPlans()
		if (plansResult.success) {
			setPlans(plansResult.plans as InvestmentPlanWithAccount[])
		} else {
			setError(plansResult.error)
		}

		setLoading(false)
	}

	const handleCreate = async () => {
		if (!formData.accountId || !formData.name || !formData.amount) {
			toast.error("Por favor, preencha todos os campos obrigatórios")
			return
		}

		const day = parseInt(formData.dayOfExecution)
		if (!isValidDayOfExecution(formData.frequency, day)) {
			toast.error(
				formData.frequency === "WEEKLY" || formData.frequency === "BIWEEKLY"
					? "O dia da semana deve estar entre 1 e 7"
					: "O dia do mês deve estar entre 1 e 31",
			)
			return
		}
		if (formData.endDate && formData.endDate < formData.startDate) {
			toast.error("A data de término deve ser posterior à data de início")
			return
		}

		setFormLoading(true)

		const input: CreateInvestmentPlanInput = {
			accountId: formData.accountId,
			name: formData.name,
			amount: parseFloat(formData.amount.replace(",", ".")),
			frequency: formData.frequency,
			dayOfExecution: day,
			startDate: dateFromInput(formData.startDate),
			endDate: formData.endDate ? dateFromInput(formData.endDate) : null,
		}

		const result = await createInvestmentPlan(input)

		if (result.success) {
			toast.success("Plano de investimento criado")
			loadData()
			onClose()
			setFormData({
				accountId: accounts[0]?.id || "",
				name: "",
				amount: "",
				frequency: "MONTHLY",
				dayOfExecution: "1",
				startDate: formatDateInput(new Date()),
				endDate: "",
			})
		} else {
			toast.error(result.error)
		}

		setFormLoading(false)
	}

	const handleToggleActive = async (plan: InvestmentPlan) => {
		const result = await updateInvestmentPlan({
			id: plan.id,
			isActive: !plan.isActive,
		})

		if (result.success) {
			toast.success(plan.isActive ? "Plano pausado" : "Plano ativado")
			loadData()
		} else {
			toast.error(result.error)
		}
	}

	const handleConfirmDelete = async () => {
		if (!planToDelete) return
		setDeleting(true)
		const result = await deleteInvestmentPlan(planToDelete.id)
		if (result.success) {
			toast.success("Plano excluído")
			setPlanToDelete(null)
			loadData()
		} else {
			toast.error(result.error)
		}
		setDeleting(false)
	}

	// Calculate totals
	const totalMonthlyInvestment = plans
		.filter((p) => p.isActive)
		.reduce((sum, plan) => sum + getMonthlyInvestmentAmount(plan), 0)

	if (loading) return <InvestmentsListSkeleton />

	const missingMonthly = goal
		? goal.requiredMonthlyInvestment - totalMonthlyInvestment
		: 0

	return (
		<div className="space-y-6">
			{/* Summary cards */}
			<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
				<StatCard
					title="Planos Ativos"
					value={plans.filter((p) => p.isActive).length.toString()}
					subtitle={`${plans.length} plano(s) total`}
					icon={TrendingUp}
					variant="info"
				/>
				{goal ? (
					<StatCard
						title="Aporte mensal necessário"
						value={formatCurrency(goal.requiredMonthlyInvestment)}
						subtitle={
							goal.status === "ACHIEVED"
								? "Meta de patrimônio atingida"
								: missingMonthly > 0
									? `Seus planos somam ${formatCurrency(totalMonthlyInvestment)} por mês: faltam ${formatCurrency(missingMonthly)}`
									: `Seus planos somam ${formatCurrency(totalMonthlyInvestment)} por mês: meta coberta`
						}
						icon={PiggyBank}
						variant={
							goal.status === "ACHIEVED" || missingMonthly <= 0
								? "positive"
								: "warning"
						}
					/>
				) : (
					<StatCard
						title="Investimento Mensal"
						value={formatCurrency(totalMonthlyInvestment)}
						subtitle="Total em planos ativos"
						icon={PiggyBank}
						variant="default"
					/>
				)}
			</div>

			{/* No investment accounts warning */}
			{accounts.length === 0 && (
				<div className="modern-card p-5 border-l-4 border-l-yellow-500">
					<div className="flex items-start gap-3">
						<div className="p-2 bg-yellow-100 rounded-lg">
							<AlertTriangle className="w-5 h-5 text-yellow-600" />
						</div>
						<div>
							<h3 className="font-semibold text-slate-900 dark:text-white">
								Sem Contas de Investimento
							</h3>
							<p className="text-sm text-slate-500 mt-1">
								Crie uma conta de investimento primeiro para configurar planos
								de investimento.
							</p>
							<Link
								href="/accounts"
								className="mt-2 inline-block text-sm font-medium text-primary"
							>
								Ir para Contas
							</Link>
						</div>
					</div>
				</div>
			)}

			{/* Header */}
			<div className="flex items-center justify-between gap-3">
				<div>
					<h2 className="text-lg font-semibold text-slate-900 dark:text-white">
						Seus planos
					</h2>
					<p className="text-xs text-slate-500">
						{plans.length} {plans.length === 1 ? "plano" : "planos"}
					</p>
				</div>
				<Button
					color="primary"
					onPress={onOpen}
					isDisabled={accounts.length === 0}
					startContent={<Plus className="w-4 h-4" />}
				>
					Novo Plano
				</Button>
			</div>

			{/* Error state */}
			{error && (
				<div className="modern-card p-5 border-l-4 border-l-red-500">
					<p className="text-red-600">{error}</p>
					<Button color="primary" size="sm" className="mt-2" onPress={loadData}>
						Tentar Novamente
					</Button>
				</div>
			)}

			{/* Plans list */}
			{!error && plans.length === 0 && (
				<div className="modern-card p-12 text-center">
					<TrendingUp className="w-12 h-12 text-slate-300 mx-auto mb-3" />
					<p className="text-slate-500">Nenhum plano de investimento ainda.</p>
					{accounts.length > 0 && (
						<Button color="primary" className="mt-4" onPress={onOpen}>
							Criar seu primeiro plano
						</Button>
					)}
				</div>
			)}

			{!error && plans.length > 0 && (
				<div className="space-y-4">
					{plans.map((plan) => (
						<InvestmentPlanCard
							key={plan.id}
							plan={plan}
							totalMonthly={totalMonthlyInvestment}
							onToggleActive={handleToggleActive}
							onDelete={setPlanToDelete}
						/>
					))}
				</div>
			)}

			<InvestmentPlanCreationModal
				isOpen={isOpen}
				onClose={onClose}
				accounts={accounts}
				formData={formData}
				setFormData={setFormData}
				onCreate={handleCreate}
				isLoading={formLoading}
				goalTarget={goal?.targetNetWorth ?? null}
				totalBalance={totalBalance}
			/>
			<InvestmentPlanDeleteModal
				planName={planToDelete?.name ?? null}
				isLoading={deleting}
				onClose={() => setPlanToDelete(null)}
				onConfirm={handleConfirmDelete}
			/>
		</div>
	)
}
