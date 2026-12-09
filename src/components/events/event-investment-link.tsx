"use client"

import { Select, SelectItem, Switch } from "@nextui-org/react"
import type { InvestmentPlanWithAccount } from "@/components/investments/investment-plan-types"
import { getPlanProgress } from "@/components/investments/investment-plan-progress"
import { getProgressPercent } from "@/lib/engines/investment-plan"
import { formatCurrency } from "@/types/finance"

export type EventInvestmentLinkState = {
	enabled: boolean
	planId: string
}

export const emptyInvestmentLink: EventInvestmentLinkState = {
	enabled: false,
	planId: "",
}

export function getContributablePlans(plans: InvestmentPlanWithAccount[]) {
	return plans.filter((plan) => plan.isActive)
}

interface EventInvestmentLinkProps {
	plans: InvestmentPlanWithAccount[]
	value: EventInvestmentLinkState
	/** Conta de origem escolhida no formulário. */
	sourceAccountId: string
	amountCents: number
	isFuture: boolean
	onToggle: (enabled: boolean) => void
	onPlanChange: (planId: string) => void
}

export function EventInvestmentLink({
	plans,
	value,
	sourceAccountId,
	amountCents,
	isFuture,
	onToggle,
	onPlanChange,
}: EventInvestmentLinkProps) {
	const plan = plans.find((item) => item.id === value.planId)
	const progress = plan ? getPlanProgress(plan) : null
	const balanceAfter = progress
		? progress.balance + (isFuture ? 0 : amountCents)
		: 0
	const percentAfter =
		progress?.targetAmount != null
			? getProgressPercent(balanceAfter, progress.targetAmount)
			: null
	const sameAccount = plan !== undefined && plan.accountId === sourceAccountId

	return (
		<div className="space-y-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/50">
			<div className="flex items-center justify-between gap-3">
				<div>
					<p className="text-sm font-medium text-slate-900 dark:text-white">
						Este lançamento é um aporte para um plano
					</p>
					<p className="text-xs text-slate-500">
						Move o valor da conta escolhida para a conta do plano e atualiza o
						progresso da meta.
					</p>
				</div>
				<Switch
					size="sm"
					aria-label="Vincular a um plano de investimento"
					isSelected={value.enabled}
					onValueChange={onToggle}
				/>
			</div>

			{value.enabled && (
				<>
					<Select
						label="Plano de investimento"
						size="sm"
						selectedKeys={value.planId ? [value.planId] : []}
						onSelectionChange={(keys) =>
							onPlanChange(String(Array.from(keys)[0] ?? ""))
						}
						isRequired
					>
						{plans.map((item) => {
							const itemProgress = getPlanProgress(item)
							return (
								<SelectItem
									key={item.id}
									textValue={item.name}
									description={`${item.account.name} · saldo ${formatCurrency(itemProgress.balance)}${
										itemProgress.targetAmount
											? ` de ${formatCurrency(itemProgress.targetAmount)}`
											: ""
									}`}
								>
									{item.name}
								</SelectItem>
							)
						})}
					</Select>

					{sameAccount && plan && (
						<p role="alert" className="text-xs text-red-600 dark:text-red-400">
							A conta escolhida é a própria conta do plano ({plan.account.name}
							). Escolha em &quot;Conta&quot; a conta de onde o dinheiro sai.
						</p>
					)}

					{progress && plan && amountCents > 0 && !sameAccount && (
						<div className="space-y-0.5 text-xs text-slate-600 dark:text-slate-300">
							<p>
								Saldo do plano: {formatCurrency(progress.balance)} →{" "}
								{formatCurrency(balanceAfter)}
								{percentAfter !== null &&
									` (${progress.progressPercent.toFixed(1)}% → ${percentAfter.toFixed(1)}% da meta)`}
							</p>
							{isFuture && (
								<p className="text-amber-600 dark:text-amber-400">
									Data futura: o aporte fica agendado e só entra no saldo do
									plano quando for confirmado.
								</p>
							)}
						</div>
					)}
				</>
			)}
		</div>
	)
}
