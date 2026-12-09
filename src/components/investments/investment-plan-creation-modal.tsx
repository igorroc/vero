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
	investmentFrequencyLabels,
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
	/** Meta do plano em reais (opcional). */
	targetAmount: string
	/** Data alvo da meta (opcional; exige a meta). */
	targetDate: string
	/** Saldo que já existia no plano antes de usá-lo no app. */
	startingBalance: string
}

interface InvestmentPlanCreationModalProps {
	isOpen: boolean
	onClose: () => void
	accounts: AccountWithBalance[]
	formData: InvestmentPlanCreationFormData
	setFormData: Dispatch<SetStateAction<InvestmentPlanCreationFormData>>
	onCreate: () => void
	isLoading: boolean
	mode: "create" | "edit"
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
	mode,
	totalBalance,
}: InvestmentPlanCreationModalProps) {
	const parsedAmount = Number(formData.amount.replace(",", "."))
	const amountCents =
		Number.isFinite(parsedAmount) && parsedAmount > 0
			? dollarsToCents(parsedAmount)
			: 0
	const monthlyEquivalent = getMonthlyEquivalent(amountCents, formData.frequency)
	const parsedTarget = Number(formData.targetAmount.replace(",", "."))
	const goalTarget =
		Number.isFinite(parsedTarget) && parsedTarget > 0
			? dollarsToCents(parsedTarget)
			: null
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
				<ModalHeader>
					{mode === "edit" ? "Editar plano de investimento" : "Novo Plano de Investimento"}
				</ModalHeader>
				<ModalBody className="gap-4">
					<Select
						label="Conta de Investimento"
						selectedKeys={formData.accountId ? [formData.accountId] : []}
						onSelectionChange={(keys) => {
							const value = Array.from(keys)[0] as string
							setFormData({ ...formData, accountId: value })
						}}
						isRequired
						isDisabled={mode === "edit"}
					>
						{accounts.map((account) => (
							<SelectItem key={account.id} textValue={account.name}>
								{account.name}
							</SelectItem>
						))}
					</Select>

					<Input label="Nome do Plano" placeholder="Ex: Reserva de Emergência" value={formData.name} onValueChange={(value) => setFormData({ ...formData, name: value })} isRequired />

					<div className="grid grid-cols-2 gap-4">
						<Input label="Valor do aporte" type="number" placeholder="0,00" description={`Quanto investir a cada ${investmentFrequencyLabels[formData.frequency].per}`} startContent={<span className="text-gray-500">R$</span>} value={formData.amount} onValueChange={(value) => setFormData({ ...formData, amount: value })} isRequired />
						<Select label="Frequência do aporte" selectedKeys={[formData.frequency]} onSelectionChange={(keys) => {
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
							que a meta do plano ({formatCurrency(goalTarget)}). Confira se o
							valor informado é o aporte, e não o valor da meta.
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

					<Input label="Data de Início" type="date" value={formData.startDate} onValueChange={(value) => setFormData({ ...formData, startDate: value })} isRequired isDisabled={mode === "edit"} />

					<div className="space-y-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/50">
						<div>
							<p className="text-sm font-medium">Meta do plano (opcional)</p>
							<p className="text-xs text-slate-500">
								Só com a meta, mostramos em quanto tempo você chega lá com o
								aporte acima. Com a data alvo, mostramos quanto aportar por mês.
							</p>
						</div>
						<div className="grid grid-cols-2 gap-4">
							<Input
								label="Valor da meta"
								description="Total que você quer juntar"
								size="sm"
								type="number"
								placeholder="60000"
								startContent={<span className="text-gray-500">R$</span>}
								value={formData.targetAmount}
								onValueChange={(value) =>
									setFormData({
										...formData,
										targetAmount: value,
										targetDate: value ? formData.targetDate : "",
									})
								}
							/>
							<Input
								label="Data alvo"
								size="sm"
								type="date"
								value={formData.targetDate}
								onValueChange={(value) =>
									setFormData({ ...formData, targetDate: value })
								}
								isDisabled={!formData.targetAmount}
							/>
						</div>
						<Input
							label="Saldo já acumulado neste plano"
							size="sm"
							type="number"
							placeholder="0,00"
							startContent={<span className="text-gray-500">R$</span>}
							value={formData.startingBalance}
							onValueChange={(value) =>
								setFormData({ ...formData, startingBalance: value })
							}
							description="Quanto você já tinha guardado para esta meta antes de usar o Vero."
						/>
					</div>
				</ModalBody>
				<ModalFooter>
					<Button variant="flat" onPress={onClose}>Cancelar</Button>
					<Button color="primary" onPress={onCreate} isLoading={isLoading}>{mode === "edit" ? "Salvar alterações" : "Criar Plano"}</Button>
				</ModalFooter>
			</ModalContent>
		</Modal>
	)
}
