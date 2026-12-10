"use client"

import { Button, Input, Tooltip } from "@nextui-org/react"
import { ArrowDown, ArrowUp, Copy, Minus } from "lucide-react"
import type { CategoryWithGroup } from "@/features/categories"
import { centsToDollars, formatCurrency } from "@/types/finance"

interface BudgetCategoryRowProps {
	category: CategoryWithGroup
	value: string
	/** Valor digitado, em centavos. */
	planned: number
	actual: number
	committed: number
	available: number
	/** Parcelas de dívida desta categoria no mês, em centavos. */
	installment: number
	/** Valor orçado nesta categoria no mês anterior, em centavos. */
	previousAmount?: number
	onValueChange: (value: string) => void
}

export function BudgetCategoryRow({
	category,
	value,
	planned,
	actual,
	committed,
	available,
	installment,
	previousAmount,
	onValueChange,
}: BudgetCategoryRowProps) {
	const hasActivity =
		actual > 0 || committed > 0 || installment > 0 || value.trim().length > 0
	const isIncome = category.categoryGroup.type === "INCOME"

	return (
		<div className="grid grid-cols-[1fr_auto] items-center gap-3 border-b p-4 last:border-0">
			<div>
				<p className="font-medium">{category.name}</p>
				<p className="text-sm text-slate-500">{category.categoryGroup.name}</p>
				{hasActivity && (
					<p className="mt-1 text-xs text-slate-500">
						{isIncome ? "Recebido" : "Realizado"} {formatCurrency(actual)} ·{" "}
						{isIncome ? "Previsto" : "Comprometido"} {formatCurrency(committed)}{" "}
						·{" "}
						{isIncome ? (
							<IncomeBalance remaining={available} />
						) : (
							<ExpenseBalance available={available} />
						)}
					</p>
				)}
				{installment > 0 && (
					<p className="mt-1 text-xs text-slate-500">
						Parcela de dívida no mês: {formatCurrency(installment)}
						{installment > planned && " (já considerada no total)"}
					</p>
				)}
			</div>
			<div className="flex flex-col gap-1">
				<div className="flex items-center gap-1">
					<Input
						aria-label={`Valor de ${category.name}`}
						type="number"
						min="0"
						step="0.01"
						placeholder="0,00"
						startContent="R$"
						value={value}
						onValueChange={onValueChange}
						className="w-32 sm:w-36"
					/>
					<Tooltip
						content={
							previousAmount
								? `Copiar mês anterior: ${formatCurrency(previousAmount)}`
								: "Sem valor no mês anterior"
						}
					>
						{/* O span mantém o tooltip ativo quando o botão está desabilitado. */}
						<span>
							<Button
								isIconOnly
								size="sm"
								variant="light"
								aria-label={`Copiar valor do mês anterior de ${category.name}`}
								isDisabled={!previousAmount}
								onPress={() => {
									if (previousAmount)
										onValueChange(centsToDollars(previousAmount).toFixed(2))
								}}
							>
								<Copy className="h-4 w-4" />
							</Button>
						</span>
					</Tooltip>
				</div>
				{previousAmount && value.trim() ? (
					<PreviousMonthComparison
						difference={planned - previousAmount}
						higherIsGood={
							isIncome || category.categoryGroup.type === "INVESTMENT"
						}
					/>
				) : null}
			</div>
		</div>
	)
}

const positiveClass = "font-medium text-emerald-600 dark:text-emerald-400"
const negativeClass = "font-medium text-red-600 dark:text-red-400"

function ExpenseBalance({ available }: { available: number }) {
	return (
		<span className={available < 0 ? negativeClass : positiveClass}>
			Disponível {formatCurrency(available)}
		</span>
	)
}

/** Em receitas, passar do planejado é bom; o que ainda falta é só pendência. */
function IncomeBalance({ remaining }: { remaining: number }) {
	if (remaining < 0) {
		return (
			<span className={positiveClass}>
				{formatCurrency(-remaining)} acima do planejado
			</span>
		)
	}
	if (remaining === 0) {
		return <span className={positiveClass}>Dentro do planejado</span>
	}
	return (
		<span className="font-medium text-slate-600 dark:text-slate-300">
			Faltam {formatCurrency(remaining)}
		</span>
	)
}

function PreviousMonthComparison({
	difference,
	higherIsGood,
}: {
	difference: number
	higherIsGood: boolean
}) {
	const isEqual = difference === 0
	const isHigher = difference > 0
	const Icon = isEqual ? Minus : isHigher ? ArrowUp : ArrowDown
	const color = isEqual
		? "text-slate-500"
		: isHigher === higherIsGood
			? "text-emerald-600 dark:text-emerald-400"
			: "text-red-600 dark:text-red-400"

	return (
		<p
			className={`flex max-w-32 items-start gap-1 text-xs sm:max-w-36 ${color}`}
		>
			<Icon className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
			{isEqual
				? "Igual ao mês anterior"
				: `${isHigher ? "+" : "−"}${formatCurrency(Math.abs(difference))} vs. mês anterior`}
		</p>
	)
}
