"use client"

import { useState } from "react"
import {
	Button,
	Chip,
	Dropdown,
	DropdownItem,
	DropdownMenu,
	DropdownTrigger,
} from "@nextui-org/react"
import { ChevronDown, ChevronUp, MoreVertical, Plus, Trash2 } from "lucide-react"
import { formatCurrency } from "@/types/finance"
import {
	getMonthlyEquivalent,
	investmentFrequencyLabels,
	type PlanGoalStatus,
} from "@/lib/engines/investment-plan"
import type { InvestmentPlanWithAccount } from "./investment-plan-types"
import {
	formatMonthYear,
	formatMonths,
	getPlanProgress,
} from "./investment-plan-progress"

interface InvestmentPlanCardProps {
	plan: InvestmentPlanWithAccount
	/** Total mensal dos planos ativos, para calcular a participação do plano. */
	totalMonthly: number
	onContribute: (plan: InvestmentPlanWithAccount) => void
	onEdit: (plan: InvestmentPlanWithAccount) => void
	onToggleActive: (plan: InvestmentPlanWithAccount) => void
	onDelete: (plan: InvestmentPlanWithAccount) => void
	onDeleteMovement: (movementId: string) => void
}

const statusChip: Record<
	Exclude<PlanGoalStatus, "NO_GOAL">,
	{ label: string; color: "success" | "primary" | "warning" }
> = {
	ACHIEVED: { label: "Meta atingida", color: "success" },
	ON_TRACK: { label: "No caminho", color: "primary" },
	BEHIND: { label: "Atrasado", color: "warning" },
}

const movementLabels = {
	CONTRIBUTION: "Aporte",
	WITHDRAWAL: "Resgate",
	YIELD: "Rendimento",
} as const

export function InvestmentPlanCard({
	plan,
	totalMonthly,
	onContribute,
	onEdit,
	onToggleActive,
	onDelete,
	onDeleteMovement,
}: InvestmentPlanCardProps) {
	const [showHistory, setShowHistory] = useState(false)
	const labels = investmentFrequencyLabels[plan.frequency]
	const progress = getPlanProgress(plan)
	const monthly = getMonthlyEquivalent(plan.amount, plan.frequency)
	const share =
		plan.isActive && totalMonthly > 0
			? Math.round((monthly / totalMonthly) * 100)
			: null
	const hasGoal = progress.status !== "NO_GOAL"
	const monthProgress =
		progress.plannedMonthly > 0
			? Math.min(100, (progress.monthContributions / progress.plannedMonthly) * 100)
			: 0
	const missingMonthly =
		progress.requiredMonthly !== null && progress.status !== "ACHIEVED"
			? Math.max(0, progress.requiredMonthly - progress.plannedMonthly)
			: 0

	return (
		<div
			className={`modern-card space-y-4 p-4 ${!plan.isActive ? "opacity-60" : ""}`}
		>
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div className="min-w-0 space-y-1">
					<div className="flex flex-wrap items-center gap-2">
						<span className="text-lg font-semibold text-slate-900 dark:text-white">
							{plan.name}
						</span>
						{!plan.isActive && (
							<Chip size="sm" variant="flat">
								Pausado
							</Chip>
						)}
						{hasGoal && progress.status !== "NO_GOAL" && (
							<Chip
								size="sm"
								variant="flat"
								color={statusChip[progress.status].color}
							>
								{statusChip[progress.status].label}
							</Chip>
						)}
					</div>
					<p className="text-sm text-slate-500">
						{plan.account.name} · {labels.name} ·{" "}
						{formatCurrency(plan.amount)} por {labels.per}
						{plan.frequency !== "MONTHLY" &&
							` (≈ ${formatCurrency(monthly)} por mês)`}
						{share !== null && ` · ${share}% do total mensal`}
					</p>
				</div>
				<div className="flex items-center gap-2">
					<Button
						color="primary"
						size="sm"
						startContent={<Plus className="h-4 w-4" />}
						onPress={() => onContribute(plan)}
					>
						Aportar
					</Button>
					<Dropdown>
						<DropdownTrigger>
							<Button
								isIconOnly
								variant="light"
								size="sm"
								aria-label={`Ações de ${plan.name}`}
							>
								<MoreVertical className="h-4 w-4" />
							</Button>
						</DropdownTrigger>
						<DropdownMenu aria-label={`Ações do plano ${plan.name}`}>
							<DropdownItem key="edit" onPress={() => onEdit(plan)}>
								Editar plano
							</DropdownItem>
							<DropdownItem key="toggle" onPress={() => onToggleActive(plan)}>
								{plan.isActive ? "Pausar" : "Ativar"}
							</DropdownItem>
							<DropdownItem
								key="delete"
								className="text-danger"
								color="danger"
								onPress={() => onDelete(plan)}
							>
								Excluir
							</DropdownItem>
						</DropdownMenu>
					</Dropdown>
				</div>
			</div>

			{/* Saldo e progresso da meta */}
			<div className="space-y-2">
				<div className="flex items-end justify-between gap-3">
					<div>
						<p className="text-xs text-slate-500">Saldo do plano</p>
						<p className="text-2xl font-bold text-slate-900 dark:text-white">
							{formatCurrency(progress.balance)}
						</p>
					</div>
					{progress.targetAmount !== null && (
						<div className="text-right">
							<p className="text-xs text-slate-500">Meta</p>
							<p className="text-lg font-semibold text-purple-600">
								{formatCurrency(progress.targetAmount)}
							</p>
						</div>
					)}
				</div>
				{hasGoal && (
					<div>
						<div
							className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
							role="progressbar"
							aria-label={`Progresso da meta de ${plan.name}`}
							aria-valuemin={0}
							aria-valuemax={100}
							aria-valuenow={Math.round(progress.progressPercent)}
						>
							<div
								className={`h-full rounded-full ${
									progress.status === "ACHIEVED"
										? "bg-emerald-500"
										: "bg-gradient-to-r from-purple-500 to-emerald-500"
								}`}
								style={{ width: `${progress.progressPercent}%` }}
							/>
						</div>
						<div className="mt-1 flex justify-between text-xs text-slate-500">
							<span>{progress.progressPercent.toFixed(1)}% da meta</span>
							{progress.remaining !== null && progress.remaining > 0 && (
								<span>Faltam {formatCurrency(progress.remaining)}</span>
							)}
						</div>
					</div>
				)}
			</div>

			{/* Métricas: quanto aportar / por quanto tempo */}
			{hasGoal ? (
				<PlanMetrics
					progress={progress}
					missingMonthly={missingMonthly}
					targetDate={plan.targetDate ? new Date(plan.targetDate) : null}
				/>
			) : (
				<p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-500 dark:bg-slate-800/50">
					Este plano ainda não tem uma meta.{" "}
					<button
						type="button"
						className="font-medium text-primary"
						onClick={() => onEdit(plan)}
					>
						Defina uma meta
					</button>{" "}
					para ver quanto aportar e em quanto tempo você chega lá.
				</p>
			)}

			{/* Aportes do mês */}
			<div className="space-y-1">
				<div className="flex justify-between text-xs text-slate-500">
					<span>Aportado neste mês</span>
					<span>
						{formatCurrency(progress.monthContributions)} de{" "}
						{formatCurrency(progress.plannedMonthly)}
					</span>
				</div>
				<div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
					<div
						className="h-full rounded-full bg-emerald-500"
						style={{ width: `${monthProgress}%` }}
					/>
				</div>
				{progress.plannedContributions > 0 && (
					<p className="text-xs text-slate-500">
						Agendado: {formatCurrency(progress.plannedContributions)} (entra no
						saldo quando confirmado)
					</p>
				)}
			</div>

			{/* Histórico */}
			{plan.movements.length > 0 && (
				<div>
					<button
						type="button"
						className="flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300"
						onClick={() => setShowHistory(!showHistory)}
						aria-expanded={showHistory}
					>
						{showHistory ? (
							<ChevronUp className="h-4 w-4" />
						) : (
							<ChevronDown className="h-4 w-4" />
						)}
						Movimentações ({plan.movements.length})
					</button>
					{showHistory && (
						<ul className="mt-2 divide-y text-sm">
							{plan.movements.slice(0, 8).map((movement) => {
								const negative = movement.kind === "WITHDRAWAL"
								return (
									<li
										key={movement.id}
										className="flex items-center justify-between gap-3 py-2"
									>
										<div className="min-w-0">
											<p className="truncate">{movement.event.description}</p>
											<p className="text-xs text-slate-500">
												{new Intl.DateTimeFormat("pt-BR").format(
													new Date(movement.event.date),
												)}{" "}
												· {movementLabels[movement.kind]}
												{movement.automatic && " · Pelo extrato da conta"}
												{movement.event.status === "PLANNED" && " · Agendado"}
											</p>
										</div>
										<div className="flex items-center gap-2">
											<span
												className={
													negative
														? "font-medium text-red-600"
														: "font-medium text-emerald-600"
												}
											>
												{negative ? "−" : "+"}
												{formatCurrency(movement.amount)}
											</span>
											{movement.automatic ? (
												// Mantém os valores alinhados com as linhas que têm botão.
												<span className="w-8" aria-hidden />
											) : (
												<Button
													isIconOnly
													size="sm"
													variant="light"
													aria-label="Excluir movimentação"
													onPress={() => onDeleteMovement(movement.id)}
												>
													<Trash2 className="h-4 w-4" />
												</Button>
											)}
										</div>
									</li>
								)
							})}
						</ul>
					)}
				</div>
			)}
		</div>
	)
}

function PlanMetrics({
	progress,
	missingMonthly,
	targetDate,
}: {
	progress: ReturnType<typeof getPlanProgress>
	missingMonthly: number
	targetDate: Date | null
}) {
	if (progress.status === "ACHIEVED") {
		return (
			<p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">
				Você atingiu a meta deste plano. Parabéns!
			</p>
		)
	}
	const tone =
		progress.status === "BEHIND"
			? "bg-amber-50 text-amber-900 dark:bg-amber-950/30 dark:text-amber-100"
			: "bg-slate-50 text-slate-700 dark:bg-slate-800/50 dark:text-slate-200"
	return (
		<div className={`space-y-1 rounded-xl p-3 text-sm ${tone}`}>
			{progress.requiredMonthly !== null && targetDate !== null && (
					<p>
						Para concluir até{" "}
						<strong>{formatMonthYear(targetDate)}</strong>
						, aporte <strong>{formatCurrency(progress.requiredMonthly)}</strong>{" "}
						por mês
						{missingMonthly > 0
							? ` — faltam ${formatCurrency(missingMonthly)} por mês em relação ao seu plano.`
							: " — o seu plano já cobre isso."}
					</p>
				)}
			{progress.monthsToGoal !== null && progress.projectedDate ? (
				<p>
					Mantendo {formatCurrency(progress.plannedMonthly)} por mês, você
					chega à meta em <strong>{formatMonths(progress.monthsToGoal)}</strong>{" "}
					(≈ {formatMonthYear(progress.projectedDate)}).
				</p>
			) : (
				<p>Defina um aporte maior que zero para estimar o prazo.</p>
			)}
		</div>
	)
}
