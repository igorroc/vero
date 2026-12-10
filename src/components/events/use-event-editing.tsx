"use client"

import { useState } from "react"
import { useDisclosure } from "@nextui-org/react"
import { useQueryClient } from "@tanstack/react-query"
import type { Event } from "@prisma/client"
import { toast } from "react-toastify"
import type { AccountWithBalance } from "@/features/accounts"
import type { CategoryWithGroup } from "@/features/categories"
import {
	previewDebtPaymentChange,
	type DebtPaymentChangeSummary,
} from "@/features/debts"
import {
	updateEvent,
	updateTransfer,
	type UpdateEventInput,
} from "@/features/events"
import { DebtPaymentChangeModal } from "@/components/debts/debt-payment-change-modal"
import { invalidateFinanceData } from "@/lib/queries"
import { centsToDollars, dateFromInput, formatDateInput } from "@/types/finance"
import {
	EventEditModal,
	type EditEventData,
	type TransferEditData,
} from "./event-edit-modal"

/**
 * Edição de lançamentos compartilhada entre a lista de lançamentos e o extrato.
 * Chame `editEvent` e renderize `editModals` na tela.
 */
export function useEventEditing({
	accounts,
	categories,
}: {
	accounts: AccountWithBalance[]
	categories: CategoryWithGroup[]
}) {
	const queryClient = useQueryClient()
	const {
		isOpen: isEditOpen,
		onOpen: onEditOpen,
		onClose: onEditClose,
	} = useDisclosure()
	const {
		isOpen: isTransferEditOpen,
		onOpen: onTransferEditOpen,
		onClose: onTransferEditClose,
	} = useDisclosure()
	const [editLoading, setEditLoading] = useState(false)
	const [editData, setEditData] = useState<EditEventData | null>(null)
	const [debtChange, setDebtChange] = useState<DebtPaymentChangeSummary | null>(
		null,
	)
	const [transferEditData, setTransferEditData] =
		useState<TransferEditData | null>(null)

	const editEvent = (event: Event) => {
		if (event.type === "TRANSFER") {
			setTransferEditData({
				id: event.id,
				description: event.description,
				amount: centsToDollars(Math.abs(event.amount)).toString(),
				date: formatDateInput(new Date(event.date)),
			})
			onTransferEditOpen()
			return
		}
		const isGenerated = event.id.startsWith("generated-")
		const templateId = isGenerated
			? event.id.split("-").slice(1, -1).join("-")
			: undefined
		setEditData({
			id: templateId ?? event.id,
			accountId: event.accountId,
			categoryId: event.categoryId || "",
			description: event.description,
			amount: centsToDollars(Math.abs(event.amount)).toString(),
			type: event.type as EditEventData["type"],
			costType: (event.costType as EditEventData["costType"]) || "RECURRENT",
			date: formatDateInput(new Date(event.date)),
			isGenerated,
			templateId,
		})
		onEditOpen()
	}
	const saveEdit = async () => {
		if (!editData) return
		setEditLoading(true)
		const input: UpdateEventInput = {
			id: editData.id,
			accountId: editData.accountId,
			categoryId: editData.categoryId,
			description: editData.description,
			amount: parseFloat(editData.amount),
			type: editData.type,
			costType: editData.type === "EXPENSE" ? editData.costType : undefined,
			date: dateFromInput(editData.date),
		}
		const result = await updateEvent(input)
		if (result.success) {
			toast.success(
				editData.isGenerated
					? "Modelo recorrente atualizado"
					: "Evento atualizado",
			)
			void invalidateFinanceData(queryClient)
			setDebtChange(null)
			onEditClose()
			setEditData(null)
		} else toast.error(result.error)
		setEditLoading(false)
	}
	const handleUpdate = async () => {
		if (!editData) return
		if (!editData.description) {
			toast.error("Descrição é obrigatória")
			return
		}
		if (!editData.categoryId) {
			toast.error("Categoria é obrigatória")
			return
		}
		if (!editData.isGenerated && editData.type === "EXPENSE") {
			setEditLoading(true)
			const preview = await previewDebtPaymentChange({
				eventId: editData.id,
				amount: parseFloat(editData.amount),
			})
			setEditLoading(false)
			if (!preview.success) {
				toast.error(preview.error)
				return
			}
			if (
				preview.linked &&
				preview.summary.oldAmount !== preview.summary.newAmount
			) {
				setDebtChange(preview.summary)
				return
			}
		}
		await saveEdit()
	}
	const handleTransferUpdate = async () => {
		if (!transferEditData) return
		setEditLoading(true)
		const result = await updateTransfer({
			id: transferEditData.id,
			description: transferEditData.description,
			amount: parseFloat(transferEditData.amount),
			date: dateFromInput(transferEditData.date),
		})
		if (result.success) {
			toast.success("Transferência atualizada")
			void invalidateFinanceData(queryClient)
			onTransferEditClose()
			setTransferEditData(null)
		} else toast.error(result.error)
		setEditLoading(false)
	}

	const editModals = (
		<>
			<DebtPaymentChangeModal
				isOpen={debtChange !== null}
				onClose={() => setDebtChange(null)}
				summary={debtChange}
				loading={editLoading}
				onConfirm={saveEdit}
			/>
			<EventEditModal
				isOpen={isEditOpen}
				onClose={onEditClose}
				editData={editData}
				setEditData={setEditData}
				isTransferOpen={isTransferEditOpen}
				onTransferClose={onTransferEditClose}
				transferEditData={transferEditData}
				setTransferEditData={setTransferEditData}
				accounts={accounts}
				categories={categories}
				isLoading={editLoading}
				onSave={handleUpdate}
				onTransferSave={handleTransferUpdate}
			/>
		</>
	)

	return { editEvent, editModals }
}
