"use client"

import { ArrowRight } from "lucide-react"
import type { DebtPaymentChangeSummary } from "@/features/debts"
import { formatCurrency } from "@/types/finance"

function Change({ from, to }: { from: number; to: number }) {
	return (
		<span className="inline-flex items-center gap-1.5 font-medium">
			<span className="text-slate-500">{formatCurrency(from)}</span>
			<ArrowRight className="h-3.5 w-3.5 text-slate-400" aria-hidden />
			<span>{formatCurrency(to)}</span>
		</span>
	)
}

export function DebtPaymentChangeSummaryView({
	summary,
}: {
	summary: DebtPaymentChangeSummary
}) {
	const delta = summary.newAmount - summary.oldAmount
	return (
		<div className="space-y-3 rounded-xl bg-slate-50 p-4 text-sm dark:bg-slate-800/50">
			<p className="font-semibold">O que vai acontecer</p>
			<ul className="space-y-2">
				<li className="flex flex-wrap items-center justify-between gap-2">
					<span>
						Pagamento {summary.installmentNumber}/{summary.installmentCount} ·{" "}
						{summary.creditor}
					</span>
					<Change from={summary.oldAmount} to={summary.newAmount} />
				</li>
				<li className="flex flex-wrap items-center justify-between gap-2">
					<span>Saldo devedor</span>
					<Change
						from={summary.outstandingBefore}
						to={summary.outstandingAfter}
					/>
				</li>
				<li className="text-slate-600 dark:text-slate-300">
					O lançamento e o saldo da conta {summary.accountName} serão ajustados
					em {formatCurrency(Math.abs(delta))}{" "}
					{delta > 0 ? "(sai mais dinheiro)" : "(volta dinheiro)"}.
				</li>
				{summary.installments.length > 0 && (
					<li>
						<p className="mb-1">Parcelas em aberto recalculadas:</p>
						<ul className="space-y-1 pl-3">
							{summary.installments.map((installment) => (
								<li
									key={installment.number}
									className="flex items-center justify-between gap-2"
								>
									<span>Parcela {installment.number}</span>
									<Change
										from={installment.plannedBefore}
										to={installment.plannedAfter}
									/>
								</li>
							))}
						</ul>
					</li>
				)}
				{summary.statusAfter === "PAID" && summary.statusBefore !== "PAID" && (
					<li className="font-medium text-emerald-600">
						A dívida será quitada.
					</li>
				)}
				{summary.statusAfter === "ACTIVE" && summary.statusBefore === "PAID" && (
					<li className="font-medium text-amber-600">
						A dívida volta a ficar ativa.
					</li>
				)}
				{summary.needsNewInstallments && (
					<li className="text-amber-600">
						Ficará saldo sem parcela pendente. Gere novas parcelas depois para
						projetá-lo.
					</li>
				)}
			</ul>
		</div>
	)
}
