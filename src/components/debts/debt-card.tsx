"use client"

import Link from "next/link"
import { Button, Chip } from "@nextui-org/react"
import { Pencil, PartyPopper, Trash2, Trophy } from "lucide-react"
import { formatCurrency } from "@/types/finance"
import { DebtInstallmentRow } from "./debt-installment-row"
import type { DebtInstallment, DebtPaymentView, DebtView } from "./debt-types"

type DebtCardProps = {
	debt: DebtView
	showDetailLink: boolean
	onPay: (installment: DebtInstallment) => void
	onCorrectPayment: (payment: DebtPaymentView) => void
	onGenerate: (debt: DebtView) => void
	onEdit: (debt: DebtView) => void
	onDelete: (debt: DebtView) => void
}

export function DebtCard({
	debt,
	showDetailLink,
	onPay,
	onCorrectPayment,
	onGenerate,
	onEdit,
	onDelete,
}: DebtCardProps) {
	const paid = debt.totalAmount - debt.outstandingAmount
	const progress = debt.totalAmount
		? Math.round((paid / debt.totalAmount) * 100)
		: 0

	const isPaid = debt.status === "PAID"
	const lastPaymentTime = debt.installments
		.flatMap((installment) => installment.payments)
		.reduce((latest, payment) => {
			const time = new Date(payment.event.date).getTime()
			return time > latest ? time : latest
		}, 0)
	const paidOffOn = lastPaymentTime
		? new Intl.DateTimeFormat("pt-BR", {
				day: "2-digit",
				month: "long",
				year: "numeric",
				timeZone: "UTC",
			}).format(new Date(lastPaymentTime))
		: null

	return (
		<section
			className={
				isPaid
					? "modern-card space-y-4 border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-5 dark:border-emerald-900/60 dark:from-emerald-950/30 dark:to-transparent"
					: "modern-card p-5 space-y-4"
			}
		>
			{isPaid && (
				<div className="flex items-center gap-3 rounded-xl bg-emerald-100/70 p-3 dark:bg-emerald-900/30">
					<span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white">
						<Trophy className="h-5 w-5" aria-hidden />
					</span>
					<div>
						<p className="flex items-center gap-1.5 text-sm font-semibold text-emerald-800 dark:text-emerald-300">
							Dívida quitada! <PartyPopper className="h-4 w-4" aria-hidden />
						</p>
						<p className="text-xs text-emerald-700/80 dark:text-emerald-300/70">
							{paidOffOn
								? `Você concluiu em ${paidOffOn}. Um peso a menos no seu fluxo de caixa.`
								: "Um peso a menos no seu fluxo de caixa."}
						</p>
					</div>
				</div>
			)}
			<div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
				<div>
					<div className="flex items-center gap-2">
						<h2 className="text-lg font-semibold">{debt.creditor}</h2>
						<Chip
							size="sm"
							color={isPaid ? "success" : "warning"}
							variant="flat"
						>
							{isPaid ? "Quitada" : "Ativa"}
						</Chip>
					</div>
					<p className="text-sm text-slate-500">{debt.description}</p>
					<p className="mt-1 text-xs text-slate-400">
						{debt.category.name} · {debt.installmentCount} parcelas geradas
					</p>
				</div>
				<div className="flex items-start gap-3 sm:text-right">
				<div className="flex gap-1">
					{debt.status !== "CANCELED" && (
						<Button
							isIconOnly
							size="sm"
							variant="light"
							aria-label="Editar dívida"
							onPress={() => onEdit(debt)}
						>
							<Pencil className="h-4 w-4" />
						</Button>
					)}
					<Button
						isIconOnly
						size="sm"
						variant="light"
						color="danger"
						aria-label="Excluir dívida"
						onPress={() => onDelete(debt)}
					>
						<Trash2 className="h-4 w-4" />
					</Button>
				</div>
				<div className="text-left sm:text-right">
					<p className="text-xs text-slate-500">
						{isPaid ? "Total quitado" : "Em aberto"}
					</p>
					<p
						className={
							isPaid
								? "text-xl font-bold text-emerald-600 dark:text-emerald-400"
								: "text-xl font-bold text-red-600"
						}
					>
						{formatCurrency(isPaid ? debt.totalAmount : debt.outstandingAmount)}
					</p>
				</div>
				</div>
			</div>
			<div>
				<div className="mb-1 flex justify-between text-xs text-slate-500">
					<span>{isPaid ? "Concluído" : "Progresso de pagamento"}</span>
					<span>{isPaid ? "100%" : `${progress}%`}</span>
				</div>
				<div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
					<div
						className={
							isPaid
								? "h-full bg-emerald-500"
								: "h-full bg-gradient-to-r from-amber-500 to-emerald-500"
						}
						style={{ width: isPaid ? "100%" : `${progress}%` }}
					/>
				</div>
			</div>
			{!showDetailLink && (
				<div className="space-y-2 border-t pt-4">
					{debt.installments.length === 0 && debt.status === "ACTIVE" ? (
						<div className="flex flex-col gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/50 sm:flex-row sm:items-center sm:justify-between">
							<p className="text-sm text-slate-500">
								Nenhuma parcela futura foi gerada.
							</p>
							<Button
								size="sm"
								color="primary"
								onPress={() => onGenerate(debt)}
							>
								Gerar parcelas
							</Button>
						</div>
					) : (
						debt.installments.map((installment) => (
							<DebtInstallmentRow
								key={installment.id}
								debt={debt}
								installment={installment}
								onPay={onPay}
								onCorrectPayment={onCorrectPayment}
							/>
						))
					)}
				</div>
			)}
			{showDetailLink && (
				<Link
					className="inline-flex text-sm font-medium text-primary"
					href={`/debts/${debt.id}`}
				>
					Ver parcelas e pagamentos
				</Link>
			)}
		</section>
	)
}
