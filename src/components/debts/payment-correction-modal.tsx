"use client"

import { useEffect, useState } from "react"
import {
	Button,
	Input,
	Modal,
	ModalBody,
	ModalContent,
	ModalFooter,
	ModalHeader,
} from "@nextui-org/react"
import { toast } from "react-toastify"
import {
	correctDebtPayment,
	previewDebtPaymentChange,
	type DebtPaymentChangeSummary,
} from "@/features/debts"
import { DebtPaymentChangeSummaryView } from "./debt-payment-change-summary"

type PaymentCorrectionModalProps = {
	paymentId: string | null
	initialAmount: number
	onClose: () => void
	onDone: () => void
}

export function PaymentCorrectionModal({
	paymentId,
	initialAmount,
	onClose,
	onDone,
}: PaymentCorrectionModalProps) {
	const [amount, setAmount] = useState("")
	const [summary, setSummary] = useState<DebtPaymentChangeSummary | null>(null)
	const [error, setError] = useState<string | null>(null)
	const [saving, setSaving] = useState(false)

	useEffect(() => {
		if (paymentId) setAmount((initialAmount / 100).toFixed(2))
		setSummary(null)
		setError(null)
	}, [paymentId, initialAmount])

	useEffect(() => {
		if (!paymentId) return
		const value = Number(amount.replace(",", "."))
		if (!Number.isFinite(value) || value <= 0) {
			setSummary(null)
			setError("Informe um valor maior que zero")
			return
		}
		let cancelled = false
		const timer = setTimeout(async () => {
			const result = await previewDebtPaymentChange({ paymentId, amount: value })
			if (cancelled) return
			if (result.success && result.linked) {
				setSummary(result.summary)
				setError(null)
			} else {
				setSummary(null)
				setError(result.success ? "Pagamento não encontrado" : result.error)
			}
		}, 300)
		return () => {
			cancelled = true
			clearTimeout(timer)
		}
	}, [paymentId, amount])

	const unchanged = summary !== null && summary.oldAmount === summary.newAmount

	const handleConfirm = async () => {
		if (!paymentId || !summary) return
		setSaving(true)
		const result = await correctDebtPayment({
			paymentId,
			amount: summary.newAmount / 100,
		})
		setSaving(false)
		if (result.success) {
			toast.success("Pagamento corrigido")
			onDone()
		} else toast.error(result.error)
	}

	return (
		<Modal
			isOpen={paymentId !== null}
			onClose={onClose}
			classNames={{ base: "mx-2 sm:mx-0" }}
		>
			<ModalContent>
				<ModalHeader>Corrigir valor do pagamento</ModalHeader>
				<ModalBody className="gap-4">
					<Input
						label="Valor pago"
						type="number"
						startContent="R$"
						value={amount}
						onValueChange={setAmount}
						isInvalid={error !== null && summary === null}
						errorMessage={error ?? undefined}
					/>
					{summary && !unchanged && (
						<DebtPaymentChangeSummaryView summary={summary} />
					)}
				</ModalBody>
				<ModalFooter>
					<Button variant="flat" onPress={onClose}>
						Cancelar
					</Button>
					<Button
						color="primary"
						isLoading={saving}
						isDisabled={!summary || unchanged}
						onPress={handleConfirm}
					>
						Confirmar correção
					</Button>
				</ModalFooter>
			</ModalContent>
		</Modal>
	)
}
