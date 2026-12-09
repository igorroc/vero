"use client"

import { useEffect, useState } from "react"
import {
	Button,
	Modal,
	ModalBody,
	ModalContent,
	ModalFooter,
	ModalHeader,
	Radio,
	RadioGroup,
	Spinner,
} from "@nextui-org/react"
import { toast } from "react-toastify"
import {
	deleteDebt,
	previewDebtDeletion,
	type DebtDeletionSummary,
} from "@/features/debts"
import { formatCurrency } from "@/types/finance"
import type { DebtView } from "./debt-types"

type DebtDeleteModalProps = {
	debt: DebtView | null
	onClose: () => void
	onDone: () => void
}

export function DebtDeleteModal({
	debt,
	onClose,
	onDone,
}: DebtDeleteModalProps) {
	const [summary, setSummary] = useState<DebtDeletionSummary | null>(null)
	const [error, setError] = useState<string | null>(null)
	const [mode, setMode] = useState<"keep" | "delete">("keep")
	const [saving, setSaving] = useState(false)

	useEffect(() => {
		if (!debt) return
		setSummary(null)
		setError(null)
		setMode("keep")
		let cancelled = false
		void previewDebtDeletion(debt.id).then((result) => {
			if (cancelled) return
			if (result.success) setSummary(result.summary)
			else setError(result.error)
		})
		return () => {
			cancelled = true
		}
	}, [debt])

	const handleDelete = async () => {
		if (!debt) return
		setSaving(true)
		const result = await deleteDebt({
			debtId: debt.id,
			deletePayments: mode === "delete",
		})
		setSaving(false)
		if (result.success) {
			toast.success("Dívida excluída")
			onDone()
		} else toast.error(result.error)
	}

	const hasPayments = (summary?.paymentCount ?? 0) > 0

	return (
		<Modal
			isOpen={debt !== null}
			onClose={onClose}
			classNames={{ base: "mx-2 sm:mx-0" }}
		>
			<ModalContent>
				<ModalHeader>Excluir dívida</ModalHeader>
				<ModalBody className="gap-4">
					{!summary && !error && <Spinner label="Calculando o impacto..." />}
					{error && <p className="text-sm text-red-600">{error}</p>}
					{summary && (
						<>
							<div className="space-y-2 rounded-xl bg-slate-50 p-4 text-sm dark:bg-slate-800/50">
								<p className="font-semibold">O que vai acontecer</p>
								<p>
									A dívida <strong>{summary.creditor}</strong> e suas{" "}
									{summary.openInstallmentCount} parcela(s) em aberto serão
									removidas, saindo da projeção e das metas.
								</p>
								{hasPayments && (
									<p>
										Ela tem {summary.paymentCount} pagamento(s) registrado(s),
										somando {formatCurrency(summary.paidAmount)}.
									</p>
								)}
							</div>
							{hasPayments && (
								<RadioGroup
									label="O que fazer com os pagamentos já realizados?"
									value={mode}
									onValueChange={(value) => setMode(value as "keep" | "delete")}
								>
									<Radio
										value="keep"
										description="Os lançamentos continuam como despesas comuns e o saldo das contas não muda."
									>
										Manter os pagamentos
									</Radio>
									<Radio
										value="delete"
										description="Os lançamentos são apagados e o dinheiro volta para as contas."
									>
										Excluir os pagamentos
									</Radio>
								</RadioGroup>
							)}
							{hasPayments && mode === "delete" && (
								<div className="space-y-1 rounded-xl bg-amber-50 p-4 text-sm text-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
									<p className="font-medium">Saldo devolvido às contas:</p>
									{summary.accounts.map((account) => (
										<p key={account.name}>
											{account.name}: +{formatCurrency(account.amount)}
										</p>
									))}
									<p className="text-xs">Esta ação não pode ser desfeita.</p>
								</div>
							)}
						</>
					)}
				</ModalBody>
				<ModalFooter>
					<Button variant="flat" onPress={onClose}>
						Cancelar
					</Button>
					<Button
						color="danger"
						isLoading={saving}
						isDisabled={!summary}
						onPress={handleDelete}
					>
						Excluir dívida
					</Button>
				</ModalFooter>
			</ModalContent>
		</Modal>
	)
}
