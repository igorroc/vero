"use client"

import {
	Button,
	Chip,
	Dropdown,
	DropdownItem,
	DropdownMenu,
	DropdownTrigger,
} from "@nextui-org/react"
import { MoreVertical } from "lucide-react"
import { formatCurrency } from "@/types/finance"
import {
	getMonthlyEquivalent,
	investmentFrequencyLabels,
} from "@/lib/engines/investment-plan"
import type { InvestmentPlanWithAccount } from "./investment-plan-types"

interface InvestmentPlanCardProps {
	plan: InvestmentPlanWithAccount
	/** Total mensal dos planos ativos, para calcular a participação do plano. */
	totalMonthly: number
	onToggleActive: (plan: InvestmentPlanWithAccount) => void
	onDelete: (plan: InvestmentPlanWithAccount) => void
}

export function InvestmentPlanCard({
	plan,
	totalMonthly,
	onToggleActive,
	onDelete,
}: InvestmentPlanCardProps) {
	const labels = investmentFrequencyLabels[plan.frequency]
	const monthly = getMonthlyEquivalent(plan.amount, plan.frequency)
	const share =
		plan.isActive && totalMonthly > 0
			? Math.round((monthly / totalMonthly) * 100)
			: null

	return (
		<div className={`modern-card p-4 ${!plan.isActive ? "opacity-60" : ""}`}>
			<div className="flex items-center justify-between gap-3">
				<div className="min-w-0 space-y-1">
					<div className="flex items-center gap-2">
						<span className="text-lg font-semibold text-slate-900 dark:text-white">
							{plan.name}
						</span>
						{!plan.isActive && (
							<Chip size="sm" variant="flat">
								Pausado
							</Chip>
						)}
					</div>
					<div className="flex items-center gap-2 text-sm text-slate-500">
						<span>{plan.account.name}</span>
						<span>|</span>
						<span>{labels.name}</span>
						<span>|</span>
						<span>
							{plan.frequency === "WEEKLY" || plan.frequency === "BIWEEKLY"
								? `Dia da semana ${plan.dayOfExecution}`
								: `Dia ${plan.dayOfExecution}`}
						</span>
					</div>
				</div>
				<div className="flex items-center gap-4">
					<div className="text-right">
						<p className="text-xl font-bold text-purple-600">
							{formatCurrency(plan.amount)}
						</p>
						<p className="text-xs text-slate-500">por {labels.per}</p>
						{plan.frequency !== "MONTHLY" && (
							<p className="text-xs text-slate-500">
								≈ {formatCurrency(monthly)} por mês
							</p>
						)}
						{share !== null && (
							<p className="text-xs text-slate-400">
								{share}% do total mensal
							</p>
						)}
					</div>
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
		</div>
	)
}
