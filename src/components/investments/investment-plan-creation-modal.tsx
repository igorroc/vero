"use client"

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
import type { Dispatch, SetStateAction } from "react"
import type { AccountWithBalance } from "@/features/accounts"
import {
	getDayOfExecutionRange,
	getMonthlyEquivalent,
	getPlanAmountWarnings,
} from "@/lib/engines/investment-plan"
import { dollarsToCents, formatCurrency } from "@/types/finance"

export interface InvestmentPlanCreationFormData {
	accountId: string
	name: string
	amount: string
	frequency: "WEEKLY" | "BIWEEKLY" | "MONTHLY" | "YEARLY"
	dayOfExecution: string
	startDate: string
	endDate: string
}

interface InvestmentPlanCreationModalProps {
	isOpen: boolean
	onClose: () => void
	accounts: AccountWithBalance[]
	formData: InvestmentPlanCreationFormData
	setFormData: Dispatch<SetStateAction<InvestmentPlanCreationFormData>>
	onCreate: () => void
	isLoading: boolean
	/** Meta de patrimônio em centavos, quando existe. */
	goalTarget: number | null
	/** Saldo total das contas em centavos. */
	totalBalance: number | null
}

export function InvestmentPlanCreationModal({
	isOpen,
	onClose,
	accounts,
	formData,
	setFormData,
	onCreate,
	isLoading,
	goalTarget,
	totalBalance,
}: InvestmentPlanCreationModalProps) {
	const parsedAmount = Number(formData.amount.replace(",", "."))
	const amountCents =
		Number.isFinite(parsedAmount) && parsedAmount > 0
			? dollarsToCents(parsedAmount)
			: 0
	const monthlyEquivalent = getMonthlyEquivalent(amountCents, formData.frequency)
	const warnings =
		amountCents > 0
			? getPlanAmountWarnings({
					amount: amountCents,
					frequency: formData.frequency,
					goalTarget,
					totalBalance,
				})
			: []
	const dayRange = getDayOfExecutionRange(formData.frequency)
	const isWeekly =
		formData.frequency === "WEEKLY" || formData.frequency === "BIWEEKLY"

	return (
		<Modal isOpen={isOpen} onClose={onClose} size="lg">
			<ModalContent>
				<ModalHeader>Novo Plano de Investimento</ModalHeader>
				<ModalBody className="gap-4">
					<Select
						label="Conta de Investimento"
						selectedKeys={formData.accountId ? [formData.accountId] : []}
						onSelectionChange={(keys) => {
							const value = Array.from(keys)[0] as string
							setFormData({ ...formData, accountId: value })
						}}
						isRequired
					>
						{accounts.map((account) => (
							<SelectItem key={account.id} textValue={account.name}>
								{account.name}
							</SelectItem>
						))}
					</Select>

					<Input label="Nome do Plano" placeholder="Ex: Reserva de Emergência" value={formData.name} onValueChange={(value) => setFormData({ ...formData, name: value })} isRequired />

					<div className="grid grid-cols-2 gap-4">
						<Input label="Valor" type="number" placeholder="0,00" startContent={<span className="text-gray-500">R$</span>} value={formData.amount} onValueChange={(value) => setFormData({ ...formData, amount: value })} isRequired />
						<Select label="Frequência" selectedKeys={[formData.frequency]} onSelectionChange={(keys) => {
							const value = Array.from(keys)[0] as typeof formData.frequency
							const range = getDayOfExecutionRange(value)
							setFormData({
								...formData,
								frequency: value,
								dayOfExecution: String(
									Math.min(
										range.max,
										Math.max(range.min, Number(formData.dayOfExecution) || 1),
									),
								),
							})
						}}>
							<SelectItem key="WEEKLY">Semanal</SelectItem>
							<SelectItem key="BIWEEKLY">Quinzenal</SelectItem>
							<SelectItem key="MONTHLY">Mensal</SelectItem>
							<SelectItem key="YEARLY">Anual</SelectItem>
						</Select>
					</div>

					{amountCents > 0 && formData.frequency !== "MONTHLY" && (
						<p className="text-xs text-slate-500">
							Equivale a ≈ {formatCurrency(monthlyEquivalent)} por mês.
						</p>
					)}
					{warnings.includes("EXCEEDS_GOAL") && goalTarget !== null && (
						<p
							role="alert"
							className="rounded-lg bg-warning-50 p-3 text-xs text-warning-800 dark:bg-warning-900/20 dark:text-warning-200"
						>
							Este aporte mensal ({formatCurrency(monthlyEquivalent)}) é maior
							que a sua meta de patrimônio ({formatCurrency(goalTarget)}).
							Confira se o valor informado é o aporte, e não o valor da meta.
						</p>
					)}
					{warnings.includes("EXCEEDS_BALANCE") &&
						!warnings.includes("EXCEEDS_GOAL") &&
						totalBalance !== null && (
							<p
								role="alert"
								className="rounded-lg bg-warning-50 p-3 text-xs text-warning-800 dark:bg-warning-900/20 dark:text-warning-200"
							>
								Este aporte mensal ({formatCurrency(monthlyEquivalent)}) é maior
								que o saldo total das suas contas (
								{formatCurrency(totalBalance)}).
							</p>
						)}

					<Input
						label={isWeekly ? "Dia da semana" : "Dia de Execução"}
						type="number"
						min={dayRange.min}
						max={dayRange.max}
						placeholder="1"
						value={formData.dayOfExecution}
						onValueChange={(value) =>
							setFormData({ ...formData, dayOfExecution: value })
						}
						description={
							isWeekly
								? "Dia da semana, de 1 a 7"
								: "Dia do mês de 1 a 31"
						}
					/>

					<div className="grid grid-cols-2 gap-4">
						<Input label="Data de Início" type="date" value={formData.startDate} onValueChange={(value) => setFormData({ ...formData, startDate: value })} isRequired />
						<Input label="Data de Término (Opcional)" type="date" value={formData.endDate} onValueChange={(value) => setFormData({ ...formData, endDate: value })} description="Deixe vazio para indefinido" />
					</div>
				</ModalBody>
				<ModalFooter>
					<Button variant="flat" onPress={onClose}>Cancelar</Button>
					<Button color="primary" onPress={onCreate} isLoading={isLoading}>Criar Plano</Button>
				</ModalFooter>
			</ModalContent>
		</Modal>
	)
}
