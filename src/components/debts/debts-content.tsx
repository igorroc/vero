"use client"

import { useEffect, useMemo, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import { Button, Spinner, useDisclosure } from "@nextui-org/react"
import { CreditCard, Plus, ReceiptText } from "lucide-react"
import { toast } from "react-toastify"
import {
	createDebt,
	generateDebtInstallments,
	registerDebtPayment,
} from "@/features/debts"
import {
	invalidateFinanceData,
	useAccountBalances,
	useCategories,
	useDebtView,
} from "@/lib/queries"
import { dateFromInput, formatCurrency, formatDateInput } from "@/types/finance"
import { StatCard } from "@/components/ui/stat-card"
import { DebtCard } from "./debt-card"
import { DebtFormModal } from "./debt-form-modal"
import { GenerationModal } from "./generation-modal"
import { PaymentModal } from "./payment-modal"
import { DebtEditModal } from "./debt-edit-modal"
import { DebtDeleteModal } from "./debt-delete-modal"
import { PaymentCorrectionModal } from "./payment-correction-modal"
import type {
	DebtFormState,
	DebtInstallment,
	DebtPaymentView,
	DebtView,
	GenerationFormState,
	PaymentFormState,
} from "./debt-types"

export function DebtsContent({ debtId }: { debtId?: string }) {
	const queryClient = useQueryClient()
	const debtsQuery = useDebtView(debtId)
	const accountsQuery = useAccountBalances()
	const categoriesQuery = useCategories()
	const debts = (debtsQuery.data ?? []) as DebtView[]
	const accounts = accountsQuery.data ?? []
	const categories = useMemo(
		() =>
			(categoriesQuery.data ?? []).filter(
				(category) => category.categoryGroupId === "debts",
			),
		[categoriesQuery.data],
	)
	const loading =
		debtsQuery.isPending || accountsQuery.isPending || categoriesQuery.isPending
	const error = debtsQuery.isError ? debtsQuery.error.message : null
	const createModal = useDisclosure()
	const paymentModal = useDisclosure()
	const generationModal = useDisclosure()
	const [selectedInstallment, setSelectedInstallment] =
		useState<DebtInstallment | null>(null)
	const [selectedDebt, setSelectedDebt] = useState<DebtView | null>(null)
	const router = useRouter()
	const [editingDebt, setEditingDebt] = useState<DebtView | null>(null)
	const [deletingDebt, setDeletingDebt] = useState<DebtView | null>(null)
	const [correcting, setCorrecting] = useState<DebtPaymentView | null>(null)
	const [formLoading, setFormLoading] = useState(false)
	const [debtForm, setDebtForm] = useState<DebtFormState>({
		creditor: "",
		description: "",
		categoryId: "",
		totalAmount: "",
	})
	const [generationForm, setGenerationForm] = useState<GenerationFormState>({
		installmentCount: "",
		firstDueDate: formatDateInput(new Date()),
	})
	const [paymentForm, setPaymentForm] = useState<PaymentFormState>({
		accountId: "",
		amount: "",
		date: formatDateInput(new Date()),
	})

	const loadData = () => invalidateFinanceData(queryClient)

	useEffect(() => {
		if (accounts[0])
			setPaymentForm((current) => ({
				...current,
				accountId: current.accountId || accounts[0].id,
			}))
	}, [accounts])
	useEffect(() => {
		if (categories[0])
			setDebtForm((current) => ({
				...current,
				categoryId: current.categoryId || categories[0].id,
			}))
	}, [categories])

	const handleCreate = async () => {
		if (
			!debtForm.creditor ||
			!debtForm.description ||
			!debtForm.categoryId ||
			!debtForm.totalAmount
		) {
			toast.error("Preencha todos os campos obrigatórios")
			return
		}
		setFormLoading(true)
		const result = await createDebt({
			...debtForm,
			totalAmount: Number(debtForm.totalAmount.replace(",", ".")),
		})
		if (result.success) {
			toast.success("Dívida cadastrada")
			createModal.onClose()
			setDebtForm({
				creditor: "",
				description: "",
				categoryId: categories[0]?.id || "",
				totalAmount: "",
			})
			await loadData()
		} else toast.error(result.error)
		setFormLoading(false)
	}

	const openGeneration = (debt: DebtView) => {
		setSelectedDebt(debt)
		setGenerationForm({
			installmentCount: "",
			firstDueDate: formatDateInput(new Date()),
		})
		generationModal.onOpen()
	}
	const handleGeneration = async () => {
		if (!selectedDebt || !generationForm.installmentCount) return
		setFormLoading(true)
		const result = await generateDebtInstallments({
			debtId: selectedDebt.id,
			installmentCount: Number(generationForm.installmentCount),
			firstDueDate: dateFromInput(generationForm.firstDueDate),
		})
		if (result.success) {
			toast.success(`${result.generatedCount} parcela(s) gerada(s)`)
			generationModal.onClose()
			await loadData()
		} else toast.error(result.error)
		setFormLoading(false)
	}

	const openPayment = (installment: DebtInstallment) => {
		setSelectedInstallment(installment)
		setPaymentForm((current) => ({
			...current,
			amount: (installment.plannedAmount / 100).toFixed(2),
		}))
		paymentModal.onOpen()
	}
	const handlePayment = async () => {
		if (!selectedInstallment || !paymentForm.accountId || !paymentForm.amount)
			return
		setFormLoading(true)
		const result = await registerDebtPayment({
			installmentId: selectedInstallment.id,
			accountId: paymentForm.accountId,
			amount: Number(paymentForm.amount.replace(",", ".")),
			date: dateFromInput(paymentForm.date),
		})
		if (result.success) {
			toast.success("Pagamento registrado")
			paymentModal.onClose()
			await loadData()
		} else toast.error(result.error)
		setFormLoading(false)
	}

	if (loading)
		return (
			<div className="flex min-h-[320px] items-center justify-center">
				<Spinner label="Carregando dívidas..." />
			</div>
		)
	const totalOutstanding = debts.reduce(
		(total, debt) => total + debt.outstandingAmount,
		0,
	)
	const nextInstallment = debts
		.flatMap((debt) => debt.installments)
		.filter((installment) => installment.plannedAmount > 0)
		.sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())[0]

	return (
		<div className="space-y-6">
			{!debtId && (
				<>
					<div className="grid gap-4 md:grid-cols-2">
						<StatCard
							title="Total em aberto"
							value={formatCurrency(totalOutstanding)}
							subtitle={`${debts.filter((debt) => debt.status === "ACTIVE").length} dívida(s) ativa(s)`}
							icon={CreditCard}
						variant="warning"
					/>
						<StatCard
							title="Próxima parcela"
							value={
								nextInstallment
									? formatCurrency(nextInstallment.plannedAmount)
									: "Sem pendências"
							}
							subtitle={
								nextInstallment
									? new Intl.DateTimeFormat("pt-BR").format(
											nextInstallment.dueDate,
										)
									: ""
							}
							icon={ReceiptText}
						variant="default"
					/>
					</div>
					<div className="flex justify-end">
						<Button
							color="primary"
							startContent={<Plus className="h-4 w-4" />}
							onPress={createModal.onOpen}
						>
							Nova Dívida
						</Button>
					</div>
				</>
			)}
			{error && (
				<div className="modern-card border-l-4 border-l-red-500 p-5 text-red-600">
					{error}
				</div>
			)}
			{!error && debts.length === 0 && (
				<div className="modern-card p-12 text-center text-slate-500">
					<CreditCard className="mx-auto mb-3 h-12 w-12 text-slate-300" />
					<p>Nenhuma dívida cadastrada.</p>
					{!debtId && (
						<Button
							className="mt-4"
							color="primary"
							onPress={createModal.onOpen}
						>
							Cadastrar primeira dívida
						</Button>
					)}
				</div>
			)}
			{debts.map((debt) => (
				<DebtCard
					key={debt.id}
					debt={debt}
					showDetailLink={!debtId}
					onPay={openPayment}
					onCorrectPayment={setCorrecting}
					onEdit={setEditingDebt}
					onDelete={setDeletingDebt}
					onGenerate={openGeneration}
				/>
			))}
			<DebtFormModal
				isOpen={createModal.isOpen}
				onClose={createModal.onClose}
				loading={formLoading}
				form={debtForm}
				categories={categories}
				onChange={setDebtForm}
				onSubmit={handleCreate}
			/>
			<GenerationModal
				isOpen={generationModal.isOpen}
				onClose={generationModal.onClose}
				loading={formLoading}
				form={generationForm}
				debt={selectedDebt}
				onChange={setGenerationForm}
				onSubmit={handleGeneration}
			/>
			<DebtEditModal
				debt={editingDebt}
				categories={categories}
				onClose={() => setEditingDebt(null)}
				onDone={() => {
					setEditingDebt(null)
					void loadData()
				}}
			/>
			<DebtDeleteModal
				debt={deletingDebt}
				onClose={() => setDeletingDebt(null)}
				onDone={() => {
					setDeletingDebt(null)
					if (debtId) router.push("/debts")
					else void loadData()
				}}
			/>
			<PaymentCorrectionModal
				paymentId={correcting?.id ?? null}
				initialAmount={correcting?.amount ?? 0}
				onClose={() => setCorrecting(null)}
				onDone={() => {
					setCorrecting(null)
					void loadData()
				}}
			/>
			<PaymentModal
				isOpen={paymentModal.isOpen}
				onClose={paymentModal.onClose}
				loading={formLoading}
				form={paymentForm}
				accounts={accounts}
				installment={selectedInstallment}
				onChange={setPaymentForm}
				onSubmit={handlePayment}
			/>
		</div>
	)
}
