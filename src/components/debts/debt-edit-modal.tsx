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
	Select,
	SelectItem,
} from "@nextui-org/react"
import { ArrowRight } from "lucide-react"
import { toast } from "react-toastify"
import type { CategoryWithGroup } from "@/features/categories"
import {
	previewDebtUpdate,
	updateDebt,
	type DebtUpdateSummary,
} from "@/features/debts"
import { formatCurrency } from "@/types/finance"
import type { DebtView } from "./debt-types"

type DebtEditModalProps = {
	debt: DebtView | null
	categories: CategoryWithGroup[]
	onClose: () => void
	onDone: () => void
}

function Change({ from, to }: { from: number; to: number }) {
	return (
		<span className="inline-flex items-center gap-1.5 font-medium">
			<span className="text-slate-500">{formatCurrency(from)}</span>
			<ArrowRight className="h-3.5 w-3.5 text-slate-400" aria-hidden />
			<span>{formatCurrency(to)}</span>
		</span>
	)
}

export function DebtEditModal({
	debt,
	categories,
	onClose,
	onDone,
}: DebtEditModalProps) {
	const [creditor, setCreditor] = useState("")
	const [description, setDescription] = useState("")
	const [categoryId, setCategoryId] = useState("")
	const [totalAmount, setTotalAmount] = useState("")
	const [summary, setSummary] = useState<DebtUpdateSummary | null>(null)
	const [error, setError] = useState<string | null>(null)
	const [saving, setSaving] = useState(false)
	const hasPayments =
		debt?.installments.some((item) => item.payments.length > 0) ?? false

	useEffect(() => {
		if (!debt) return
		setCreditor(debt.creditor)
		setDescription(debt.description)
		setCategoryId(debt.categoryId)
		setTotalAmount((debt.totalAmount / 100).toFixed(2))
		setSummary(null)
		setError(null)
	}, [debt])

	useEffect(() => {
		if (!debt) return
		const value = Number(totalAmount.replace(",", "."))
		if (!Number.isFinite(value) || value <= 0) {
			setSummary(null)
			setError("Informe um valor total maior que zero")
			return
		}
		let cancelled = false
		const timer = setTimeout(async () => {
			const result = await previewDebtUpdate({
				debtId: debt.id,
				creditor,
				description,
				categoryId,
				totalAmount: value,
			})
			if (cancelled) return
			if (result.success) {
				setSummary(result.summary)
				setError(null)
			} else {
				setSummary(null)
				setError(result.error)
			}
		}, 300)
		return () => {
			cancelled = true
			clearTimeout(timer)
		}
	}, [debt, creditor, description, categoryId, totalAmount])

	const textChanged =
		summary !== null &&
		(summary.creditor.before !== summary.creditor.after ||
			summary.description.before !== summary.description.after ||
			summary.categoryChanged)
	const totalChanged =
		summary !== null && summary.totalAmount.before !== summary.totalAmount.after
	const hasChanges = textChanged || totalChanged

	const handleSave = async () => {
		if (!debt || !summary) return
		setSaving(true)
		const result = await updateDebt({
			debtId: debt.id,
			creditor,
			description,
			categoryId,
			totalAmount: summary.totalAmount.after / 100,
		})
		setSaving(false)
		if (result.success) {
			toast.success("Dívida atualizada")
			onDone()
		} else toast.error(result.error)
	}

	return (
		<Modal
			isOpen={debt !== null}
			onClose={onClose}
			size="lg"
			scrollBehavior="inside"
			classNames={{ base: "mx-2 sm:mx-0" }}
		>
			<ModalContent>
				<ModalHeader>Editar dívida</ModalHeader>
				<ModalBody className="gap-4">
					<Input label="Credor" value={creditor} onValueChange={setCreditor} />
					<Input
						label="Descrição"
						value={description}
						onValueChange={setDescription}
					/>
					<Select
						label="Categoria de dívida"
						selectedKeys={categoryId ? [categoryId] : []}
						onSelectionChange={(keys) =>
							setCategoryId(String(Array.from(keys)[0] ?? ""))
						}
						isDisabled={hasPayments}
						description={
							hasPayments
								? "Bloqueada: os pagamentos já foram lançados nesta categoria."
								: undefined
						}
					>
						{categories.map((category) => (
							<SelectItem key={category.id}>{category.name}</SelectItem>
						))}
					</Select>
					<Input
						label="Valor total da dívida"
						type="number"
						startContent="R$"
						value={totalAmount}
						onValueChange={setTotalAmount}
						isInvalid={error !== null && summary === null}
						errorMessage={error ?? undefined}
					/>
					{summary && hasChanges && (
						<div className="space-y-2 rounded-xl bg-slate-50 p-4 text-sm dark:bg-slate-800/50">
							<p className="font-semibold">O que vai acontecer</p>
							{textChanged && (
								<p className="text-slate-600 dark:text-slate-300">
									Credor, descrição e categoria serão atualizados na dívida. Os
									lançamentos de pagamentos antigos mantêm o texto que já tinham.
								</p>
							)}
							{totalChanged && (
								<>
									<div className="flex flex-wrap items-center justify-between gap-2">
										<span>Valor total</span>
										<Change
											from={summary.totalAmount.before}
											to={summary.totalAmount.after}
										/>
									</div>
									<div className="flex flex-wrap items-center justify-between gap-2">
										<span>Saldo devedor (já pago: {formatCurrency(summary.paidAmount)})</span>
										<Change
											from={summary.outstanding.before}
											to={summary.outstanding.after}
										/>
									</div>
									{summary.installments.map((installment) => (
										<div
											key={installment.number}
											className="flex items-center justify-between gap-2 pl-3"
										>
											<span>Parcela {installment.number}</span>
											<Change
												from={installment.plannedBefore}
												to={installment.plannedAfter}
											/>
										</div>
									))}
									{summary.status.after === "PAID" &&
										summary.status.before !== "PAID" && (
											<p className="font-medium text-emerald-600">
												A dívida será quitada.
											</p>
										)}
									{summary.status.after === "ACTIVE" &&
										summary.status.before === "PAID" && (
											<p className="font-medium text-amber-600">
												A dívida volta a ficar ativa.
											</p>
										)}
									{summary.needsNewInstallments && (
										<p className="text-amber-600">
											Ficará saldo sem parcela pendente. Gere novas parcelas para
											projetá-lo.
										</p>
									)}
								</>
							)}
						</div>
					)}
				</ModalBody>
				<ModalFooter>
					<Button variant="flat" onPress={onClose}>
						Cancelar
					</Button>
					<Button
						color="primary"
						isLoading={saving}
						isDisabled={!summary || !hasChanges}
						onPress={handleSave}
					>
						Salvar alterações
					</Button>
				</ModalFooter>
			</ModalContent>
		</Modal>
	)
}
