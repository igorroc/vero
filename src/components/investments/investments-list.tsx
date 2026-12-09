"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Button, useDisclosure } from "@nextui-org/react"
import {
	getInvestmentPlans,
	createInvestmentPlan,
	deleteInvestmentPlan,
	deleteInvestmentMovement,
	updateInvestmentPlan,
	getMonthlyInvestmentAmount,
	type CreateInvestmentPlanInput,
} from "@/features/investments"
import {
	getAccountBalances,
	type AccountWithBalance,
} from "@/features/accounts"
import {
	centsToDollars,
	dateFromInput,
	formatCurrency,
	formatDateInput,
} from "@/types/finance"
import { isValidDayOfExecution } from "@/lib/engines/investment-plan"
import { toast } from "react-toastify"
import {
	Plus,
	TrendingUp,
	PiggyBank,
	AlertTriangle,
	Wallet,
} from "lucide-react"
import { StatCard } from "@/components/ui/stat-card"
import { InvestmentPlanCard } from "./investment-plan-card"
import { InvestmentPlanDeleteModal } from "./investment-plan-delete-modal"
import { InvestmentContributionModal } from "./investment-contribution-modal"
import { InvestmentsListSkeleton } from "./investments-skeleton"
import {
	InvestmentPlanCreationModal,
	type InvestmentPlanCreationFormData,
} from "./investment-plan-creation-modal"
import type { InvestmentPlanWithAccount } from "./investment-plan-types"
import { getPlanProgress } from "./investment-plan-progress"

const emptyForm = (accountId = ""): InvestmentPlanCreationFormData => ({
	accountId,
	name: "",
	amount: "",
	frequency: "MONTHLY",
	dayOfExecution: "1",
	startDate: formatDateInput(new Date()),
	targetAmount: "",
	targetDate: "",
	startingBalance: "",
})

export function InvestmentsList() {
	const [plans, setPlans] = useState<InvestmentPlanWithAccount[]>([])
	const [allAccounts, setAllAccounts] = useState<AccountWithBalance[]>([])
	const [accounts, setAccounts] = useState<AccountWithBalance[]>([])
	const [totalBalance, setTotalBalance] = useState<number | null>(null)
	const [planToDelete, setPlanToDelete] =
		useState<InvestmentPlanWithAccount | null>(null)
	const [planToContribute, setPlanToContribute] =
		useState<InvestmentPlanWithAccount | null>(null)
	const [editingPlan, setEditingPlan] =
		useState<InvestmentPlanWithAccount | null>(null)
	const [deleting, setDeleting] = useState(false)
	const [loading, setLoading] = useState(true)
	const [error, setError] = useState<string | null>(null)
	const { isOpen, onOpen, onClose } = useDisclosure()
	const [formLoading, setFormLoading] = useState(false)
	const [formData, setFormData] =
		useState<InvestmentPlanCreationFormData>(emptyForm())

	useEffect(() => {
		loadData()
	}, [])

	/** `silent` mantém a tela visível ao recarregar após uma ação. */
	const loadData = async (silent = false) => {
		if (!silent) setLoading(true)
		setError(null)

		const accountsResult = await getAccountBalances()
		if (accountsResult.success) {
			const investmentAccounts = accountsResult.accounts.filter(
				(a) => a.type === "INVESTMENT",
			)
			setAllAccounts(accountsResult.accounts)
			setTotalBalance(accountsResult.totalBalance)
			setAccounts(investmentAccounts)
			if (investmentAccounts.length > 0) {
				setFormData((prev) =>
					prev.accountId
						? prev
						: { ...prev, accountId: investmentAccounts[0].id },
				)
			}
		}

		const plansResult = await getInvestmentPlans()
		if (plansResult.success) {
			setPlans(plansResult.plans)
		} else {
			setError(plansResult.error)
		}

		setLoading(false)
	}

	const openCreate = () => {
		setEditingPlan(null)
		setFormData(emptyForm(accounts[0]?.id ?? ""))
		onOpen()
	}

	const openEdit = (plan: InvestmentPlanWithAccount) => {
		setEditingPlan(plan)
		setFormData({
			accountId: plan.accountId,
			name: plan.name,
			amount: String(centsToDollars(plan.amount)),
			frequency: plan.frequency,
			dayOfExecution: String(plan.dayOfExecution),
			startDate: formatDateInput(new Date(plan.startDate)),
			targetAmount:
				plan.targetAmount !== null
					? String(centsToDollars(plan.targetAmount))
					: "",
			targetDate: plan.targetDate
				? formatDateInput(new Date(plan.targetDate))
				: "",
			startingBalance:
				plan.startingBalance > 0
					? String(centsToDollars(plan.startingBalance))
					: "",
		})
		onOpen()
	}

	const handleSave = async () => {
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
		const toNumber = (value: string) => Number(value.replace(",", "."))
		const targetAmount = formData.targetAmount
			? toNumber(formData.targetAmount)
			: null
		const startingBalance = formData.startingBalance
			? toNumber(formData.startingBalance)
			: 0
		if (targetAmount !== null && !(targetAmount > 0)) {
			toast.error("A meta deve ser maior que zero")
			return
		}
		if (!Number.isFinite(startingBalance) || startingBalance < 0) {
			toast.error("O saldo acumulado não pode ser negativo")
			return
		}
		const targetDate =
			targetAmount !== null && formData.targetDate
				? dateFromInput(formData.targetDate)
				: null
		if (targetDate && targetDate <= new Date()) {
			toast.error("A data alvo deve ser futura")
			return
		}

		setFormLoading(true)
		const amount = toNumber(formData.amount)

		const result = editingPlan
			? await updateInvestmentPlan({
					id: editingPlan.id,
					name: formData.name,
					amount,
					frequency: formData.frequency,
					dayOfExecution: day,
					targetAmount,
					targetDate,
					startingBalance,
				})
			: await createInvestmentPlan({
					accountId: formData.accountId,
					name: formData.name,
					amount,
					frequency: formData.frequency,
					dayOfExecution: day,
					startDate: dateFromInput(formData.startDate),
					targetAmount,
					targetDate,
					startingBalance,
				} satisfies CreateInvestmentPlanInput)

		if (result.success) {
			toast.success(
				editingPlan ? "Plano atualizado" : "Plano de investimento criado",
			)
			loadData(true)
			onClose()
		} else {
			toast.error(result.error)
		}

		setFormLoading(false)
	}

	const handleToggleActive = async (plan: InvestmentPlanWithAccount) => {
		const result = await updateInvestmentPlan({
			id: plan.id,
			isActive: !plan.isActive,
		})

		if (result.success) {
			toast.success(plan.isActive ? "Plano pausado" : "Plano ativado")
			loadData(true)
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
			loadData(true)
		} else {
			toast.error(result.error)
		}
		setDeleting(false)
	}

	const handleDeleteMovement = async (movementId: string) => {
		if (!confirm("Excluir esta movimentação? O lançamento também será removido."))
			return
		const result = await deleteInvestmentMovement(movementId)
		if (result.success) {
			toast.success("Movimentação excluída")
			loadData(true)
		} else {
			toast.error(result.error)
		}
	}

	// Totals
	const activePlans = plans.filter((p) => p.isActive)
	const totalMonthlyInvestment = activePlans.reduce(
		(sum, plan) => sum + getMonthlyInvestmentAmount(plan),
		0,
	)
	const progresses = plans.map((plan) => getPlanProgress(plan))
	const totalInPlans = progresses.reduce((sum, p) => sum + p.balance, 0)
	const achievedCount = progresses.filter((p) => p.status === "ACHIEVED").length
	const activeProgresses = plans
		.map((plan, index) => ({ plan, progress: progresses[index] }))
		.filter(({ plan }) => plan.isActive)
	const monthContributed = activeProgresses.reduce(
		(sum, { progress }) => sum + progress.monthContributions,
		0,
	)
	const monthPlanned = activeProgresses.reduce(
		(sum, { progress }) => sum + progress.plannedMonthly,
		0,
	)
	const monthMissing = Math.max(0, monthPlanned - monthContributed)
	const scheduled = activeProgresses.reduce(
		(sum, { progress }) => sum + progress.plannedContributions,
		0,
	)

	if (loading) return <InvestmentsListSkeleton />

	// Planos com meta e prazo: quanto aportar por mês para chegar a tempo
	const deadlinePlans = activeProgresses.filter(
		({ progress }) =>
			progress.requiredMonthly !== null && progress.status !== "ACHIEVED",
	)
	const requiredMonthlyTotal = deadlinePlans.reduce(
		(sum, { progress }) => sum + (progress.requiredMonthly ?? 0),
		0,
	)
	const deadlinePlannedTotal = deadlinePlans.reduce(
		(sum, { progress }) => sum + progress.plannedMonthly,
		0,
	)
	const missingMonthly = requiredMonthlyTotal - deadlinePlannedTotal

	return (
		<div className="space-y-6">
			{/* Summary cards */}
			<div className="grid grid-cols-1 gap-4 md:grid-cols-3">
				<StatCard
					title="Saldo nos planos"
					value={formatCurrency(totalInPlans)}
					subtitle={`${activePlans.length} ativo(s) de ${plans.length} plano(s)${
						achievedCount > 0 ? ` · ${achievedCount} meta(s) atingida(s)` : ""
					}`}
					icon={TrendingUp}
					variant="info"
				/>
				<StatCard
					title="Aportes do mês"
					value={`${formatCurrency(monthContributed)}`}
					subtitle={
						monthPlanned === 0
							? "Nenhum plano ativo"
							: monthMissing > 0
								? `de ${formatCurrency(monthPlanned)} planejados · faltam ${formatCurrency(monthMissing)}${
										scheduled > 0
											? ` (${formatCurrency(scheduled)} agendados)`
											: ""
									}`
								: `de ${formatCurrency(monthPlanned)} planejados · cumprido`
					}
					icon={Wallet}
					variant={
						monthPlanned > 0 && monthMissing === 0 ? "positive" : "default"
					}
				/>
				{deadlinePlans.length > 0 ? (
					<StatCard
						title="Aporte mensal necessário"
						value={formatCurrency(requiredMonthlyTotal)}
						subtitle={
							missingMonthly > 0
								? `Para as metas com prazo. Seus planos somam ${formatCurrency(deadlinePlannedTotal)} por mês: faltam ${formatCurrency(missingMonthly)}`
								: `Para as metas com prazo. Seus planos somam ${formatCurrency(deadlinePlannedTotal)} por mês: cobertos`
						}
						icon={PiggyBank}
						variant={missingMonthly > 0 ? "warning" : "positive"}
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
				<div className="modern-card border-l-4 border-l-yellow-500 p-5">
					<div className="flex items-start gap-3">
						<div className="rounded-lg bg-yellow-100 p-2">
							<AlertTriangle className="h-5 w-5 text-yellow-600" />
						</div>
						<div>
							<h3 className="font-semibold text-slate-900 dark:text-white">
								Sem Contas de Investimento
							</h3>
							<p className="mt-1 text-sm text-slate-500">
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
					onPress={openCreate}
					isDisabled={accounts.length === 0}
					startContent={<Plus className="h-4 w-4" />}
				>
					Novo Plano
				</Button>
			</div>

			{/* Error state */}
			{error && (
				<div className="modern-card border-l-4 border-l-red-500 p-5">
					<p className="text-red-600">{error}</p>
					<Button
						color="primary"
						size="sm"
						className="mt-2"
						onPress={() => loadData()}
					>
						Tentar Novamente
					</Button>
				</div>
			)}

			{/* Plans list */}
			{!error && plans.length === 0 && (
				<div className="modern-card p-12 text-center">
					<TrendingUp className="mx-auto mb-3 h-12 w-12 text-slate-300" />
					<p className="text-slate-500">Nenhum plano de investimento ainda.</p>
					{accounts.length > 0 && (
						<Button color="primary" className="mt-4" onPress={openCreate}>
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
							onContribute={setPlanToContribute}
							onEdit={openEdit}
							onToggleActive={handleToggleActive}
							onDelete={setPlanToDelete}
							onDeleteMovement={handleDeleteMovement}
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
				onCreate={handleSave}
				isLoading={formLoading}
				mode={editingPlan ? "edit" : "create"}
				totalBalance={totalBalance}
			/>
			<InvestmentContributionModal
				plan={planToContribute}
				accounts={allAccounts}
				onClose={() => setPlanToContribute(null)}
				onSuccess={() => loadData(true)}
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
