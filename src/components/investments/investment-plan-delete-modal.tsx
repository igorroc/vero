"use client"

import {
	Button,
	Modal,
	ModalBody,
	ModalContent,
	ModalFooter,
	ModalHeader,
} from "@nextui-org/react"

interface InvestmentPlanDeleteModalProps {
	planName: string | null
	isLoading: boolean
	onClose: () => void
	onConfirm: () => void
}

export function InvestmentPlanDeleteModal({
	planName,
	isLoading,
	onClose,
	onConfirm,
}: InvestmentPlanDeleteModalProps) {
	return (
		<Modal isOpen={planName !== null} onClose={onClose} size="md">
			<ModalContent>
				<ModalHeader>Excluir plano de investimento</ModalHeader>
				<ModalBody>
					<p className="text-sm">
						Tem certeza que deseja excluir o plano <strong>{planName}</strong>?
						Essa ação não pode ser desfeita.
					</p>
					<p className="text-xs text-slate-500">
						Os saldos das suas contas não são alterados.
					</p>
				</ModalBody>
				<ModalFooter>
					<Button variant="flat" onPress={onClose}>
						Cancelar
					</Button>
					<Button color="danger" onPress={onConfirm} isLoading={isLoading}>
						Excluir plano
					</Button>
				</ModalFooter>
			</ModalContent>
		</Modal>
	)
}
