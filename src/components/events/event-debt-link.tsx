"use client"

import { Select, SelectItem, Switch } from "@nextui-org/react"
import type { DebtView } from "@/components/debts/debt-types"
import { formatCurrency } from "@/types/finance"

export type EventDebtLinkState = {
	enabled: boolean
	debtId: string
	installmentId: string
}

export const emptyDebtLink: EventDebtLinkState = {
	enabled: false,
	debtId: "",
	installmentId: "",
}

export function getPayableDebts(debts: DebtView[]) {
	return debts.filter(
		(debt) =>
			debt.status === "ACTIVE" &&
			debt.installments.some((installment) => installment.payments.length === 0),
	)
}

export function getOpenInstallments(debt: DebtView) {
	return debt.installments.filter(
		(installment) => installment.payments.length === 0,
	)
}

export function buildDebtPaymentDescription(
	debt: DebtView,
	installmentNumber: number,
) {
	return `Pagamento ${installmentNumber}/${debt.installmentCount} - ${debt.creditor}`
}

interface EventDebtLinkProps {
	debts: DebtView[]
	value: EventDebtLinkState
	amountCents: number
	onToggle: (enabled: boolean) => void
	onDebtChange: (debtId: string) => void
	onInstallmentChange: (installmentId: string) => void
}

export function EventDebtLink({
	debts,
	value,
	amountCents,
	onToggle,
	onDebtChange,
	onInstallmentChange,
}: EventDebtLinkProps) {
	const debt = debts.find((item) => item.id === value.debtId)
	const openInstallments = debt ? getOpenInstallments(debt) : []
	const remaining = debt ? debt.outstandingAmount - amountCents : 0
	const exceedsBalance = debt !== undefined && remaining < 0

	return (
		<div className="space-y-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/50">
			<div className="flex items-center justify-between gap-3">
				<div>
					<p className="font-medium text-sm text-slate-900 dark:text-white">
						Este lançamento paga uma dívida
					</p>
					<p className="text-xs text-slate-500">
						Abate o saldo da dívida e recalcula as parcelas futuras.
					</p>
				</div>
				<Switch
					size="sm"
					aria-label="Vincular a uma dívida"
					isSelected={value.enabled}
					onValueChange={onToggle}
				/>
			</div>

			{value.enabled && (
				<>
					<Select
						label="Dívida"
						size="sm"
						selectedKeys={value.debtId ? [value.debtId] : []}
						onSelectionChange={(keys) =>
							onDebtChange(String(Array.from(keys)[0] ?? ""))
						}
						isRequired
					>
						{debts.map((item) => (
							<SelectItem
								key={item.id}
								textValue={item.creditor}
								description={`Em aberto: ${formatCurrency(item.outstandingAmount)}`}
							>
								{item.creditor} · {item.description}
							</SelectItem>
						))}
					</Select>

					{debt && (
						<Select
							label="Parcela"
							size="sm"
							selectedKeys={value.installmentId ? [value.installmentId] : []}
							onSelectionChange={(keys) =>
								onInstallmentChange(String(Array.from(keys)[0] ?? ""))
							}
							isRequired
						>
							{openInstallments.map((installment) => (
								<SelectItem
									key={installment.id}
									textValue={`Parcela ${installment.number}/${debt.installmentCount}`}
									description={`Previsto: ${formatCurrency(installment.plannedAmount)}`}
								>
									Parcela {installment.number}/{debt.installmentCount} ·{" "}
									{new Intl.DateTimeFormat("pt-BR", {
										timeZone: "UTC",
									}).format(new Date(installment.dueDate))}
								</SelectItem>
							))}
						</Select>
					)}

					{debt && amountCents > 0 && (
						<p
							className={
								exceedsBalance
									? "text-xs text-red-600 dark:text-red-400"
									: "text-xs text-slate-600 dark:text-slate-300"
							}
						>
							{exceedsBalance
								? "O valor supera o saldo da dívida."
								: `Saldo da dívida: ${formatCurrency(debt.outstandingAmount)} → ${formatCurrency(remaining)}`}
						</p>
					)}
					<p className="text-xs text-slate-500">
						A categoria da dívida é usada automaticamente e a data deve ser
						hoje ou anterior.
					</p>
				</>
			)}
		</div>
	)
}
