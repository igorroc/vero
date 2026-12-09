"use client"

import {
	Button,
	Modal,
	ModalBody,
	ModalContent,
	ModalFooter,
	ModalHeader,
} from "@nextui-org/react"
import type { DebtPaymentChangeSummary } from "@/features/debts"
import { DebtPaymentChangeSummaryView } from "./debt-payment-change-summary"

type DebtPaymentChangeModalProps = {
	isOpen: boolean
	onClose: () => void
	summary: DebtPaymentChangeSummary | null
	loading: boolean
	onConfirm: () => void
}

/** Confirmação com resumo, usada quando o valor de um pagamento de dívida muda. */
export function DebtPaymentChangeModal({
	isOpen,
	onClose,
	summary,
	loading,
	onConfirm,
}: DebtPaymentChangeModalProps) {
	return (
		<Modal isOpen={isOpen} onClose={onClose} classNames={{ base: "mx-2 sm:mx-0" }}>
			<ModalContent>
				<ModalHeader>Este lançamento é um pagamento de dívida</ModalHeader>
				<ModalBody>
					{summary && <DebtPaymentChangeSummaryView summary={summary} />}
				</ModalBody>
				<ModalFooter>
					<Button variant="flat" onPress={onClose}>
						Voltar
					</Button>
					<Button color="primary" isLoading={loading} onPress={onConfirm}>
						Confirmar alteração
					</Button>
				</ModalFooter>
			</ModalContent>
		</Modal>
	)
}
