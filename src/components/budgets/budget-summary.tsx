import { CheckCircle2, PiggyBank, TrendingDown } from "lucide-react"
import type { BudgetPlanSummary } from "@/lib/engines/budget-report"
import { formatCurrency } from "@/types/finance"

const rows = [
	{ type: "ESSENTIAL", label: "Essencial" },
	{ type: "LIFESTYLE", label: "Estilo de vida" },
	{ type: "INVESTMENT", label: "Investimentos" },
] as const

interface BudgetSummaryProps {
	summary: BudgetPlanSummary
}

export function BudgetSummary({ summary }: BudgetSummaryProps) {
	const { income, outgoing, surplus, surplusPercent, byType } = summary
	const tone =
		surplus > 0 ? "positive" : surplus === 0 ? "balanced" : "negative"

	return (
		<section
			className="modern-card overflow-hidden"
			aria-labelledby="budget-summary-title"
		>
			<h2 id="budget-summary-title" className="border-b p-4 font-semibold">
				Resumo do orçamento
			</h2>
			<dl className="divide-y text-sm">
				<SummaryRow label="Receitas previstas" value={formatCurrency(income)} />
				{rows.map(({ type, label }) => (
					<SummaryRow
						key={type}
						label={label}
						value={`− ${formatCurrency(byType[type].amount)}`}
						hint={
							income > 0
								? `${byType[type].percentOfIncome.toFixed(1)}% das receitas`
								: undefined
						}
					/>
				))}
				<SummaryRow
					label="Total de saídas"
					value={`− ${formatCurrency(outgoing)}`}
					strong
				/>
			</dl>
			<div
				className={
					tone === "positive"
						? "flex gap-3 bg-emerald-50 p-4 text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-100"
						: tone === "balanced"
							? "flex gap-3 bg-slate-50 p-4 dark:bg-slate-800/50"
							: "flex gap-3 bg-red-50 p-4 text-red-900 dark:bg-red-950/30 dark:text-red-100"
				}
			>
				{tone === "positive" ? (
					<PiggyBank className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
				) : tone === "balanced" ? (
					<CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
				) : (
					<TrendingDown className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
				)}
				<div>
					<p className="font-semibold">
						{tone === "positive" &&
							`Possível sobra: ${formatCurrency(surplus)} (${surplusPercent.toFixed(1)}% das receitas)`}
						{tone === "balanced" && "Orçamento equilibrado: sem sobra prevista"}
						{tone === "negative" &&
							`Sem sobra: faltam ${formatCurrency(Math.abs(surplus))}`}
					</p>
					<p className="text-xs opacity-80">
						{tone === "positive" &&
							"É o que deve restar se você gastar exatamente o planejado. Considere direcioná-la para a reserva de segurança ou para investimentos."}
						{tone === "balanced" &&
							"Todas as receitas previstas estão alocadas. Qualquer gasto acima do planejado vai gerar déficit."}
						{tone === "negative" &&
							"As saídas orçadas superam as receitas previstas. Reduza valores ou revise as receitas."}
					</p>
				</div>
			</div>
		</section>
	)
}

function SummaryRow({
	label,
	value,
	hint,
	strong,
}: {
	label: string
	value: string
	hint?: string
	strong?: boolean
}) {
	return (
		<div className="flex items-center justify-between gap-3 px-4 py-3">
			<dt className={strong ? "font-medium" : "text-slate-600 dark:text-slate-300"}>
				{label}
			</dt>
			<dd className="text-right">
				<span className={strong ? "font-semibold" : undefined}>{value}</span>
				{hint && <span className="block text-xs text-slate-500">{hint}</span>}
			</dd>
		</div>
	)
}
