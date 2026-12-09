"use client"

import { useEffect, useState } from "react"
import {
	Button,
	Chip,
	Input,
	Modal,
	ModalBody,
	ModalContent,
	ModalFooter,
	ModalHeader,
	Select,
	SelectItem,
} from "@nextui-org/react"
import { toast } from "react-toastify"
import { registerInvestmentContribution } from "@/features/investments"
import type { AccountWithBalance } from "@/features/accounts"
import {
	dateFromInput,
	dollarsToCents,
	formatCurrency,
	formatDateInput,
} from "@/types/finance"
import { getProgressPercent } from "@/lib/engines/investment-plan"
import type { InvestmentPlanWithAccount } from "./investment-plan-types"
import { getPlanProgress } from "./investment-plan-progress"

interface InvestmentContributionModalProps {
	plan: InvestmentPlanWithAccount | null
	accounts: AccountWithBalance[]
	onClose: () => void
	onSuccess: () => void
}

const accountTypeOrder = { BANK: 0, CASH: 1, INVESTMENT: 2 } as const

export function InvestmentContributionModal({
	plan,
	accounts,
	onClose,
	onSuccess,
}: InvestmentContributionModalProps) {
	const [fromAccountId, setFromAccountId] = useState("")
	const [amount, setAmount] = useState("")
	const [date, setDate] = useState(formatDateInput(new Date()))
	const [description, setDescription] = useState("")
	const [loading, setLoading] = useState(false)

	const sourceAccounts = accounts
		.filter((account) => account.id !== plan?.accountId)
		.sort((a, b) => accountTypeOrder[a.type] - accountTypeOrder[b.type])

	useEffect(() => {
		if (!plan) return
		setAmount(String(plan.amount / 100))
		setDate(formatDateInput(new Date()))
		setDescription("")
		setFromAccountId((current) =>
			sourceAccounts.some((account) => account.id === current)
				? current
				: (sourceAccounts[0]?.id ?? ""),
		)
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [plan?.id])

	if (!plan) return null

	const progress = getPlanProgress(plan)
	const parsed = Number(amount.replace(",", "."))
	const amountCents =
		Number.isFinite(parsed) && parsed > 0 ? dollarsToCents(parsed) : 0
	const todayInput = formatDateInput(new Date())
	const isFuture = date > todayInput
	const source = sourceAccounts.find((account) => account.id === fromAccountId)
	const balanceAfter = progress.balance + (isFuture ? 0 : amountCents)
	const percentAfter = progress.targetAmount
		? getProgressPercent(balanceAfter, progress.targetAmount)
		: null
	const missingThisMonth = Math.max(
		0,
		progress.plannedMonthly - progress.monthContributions,
	)
	const suggestions = [
		{ label: "Aporte planejado", cents: plan.amount },
		...(missingThisMonth > 0 && missingThisMonth !== plan.amount
			? [{ label: "Falta no mês", cents: missingThisMonth }]
			: []),
		...(progress.remaining && progress.remaining > 0
			? [{ label: "Restante da meta", cents: progress.remaining }]
			: []),
	]

	const handleSubmit = async () => {
		if (!fromAccountId || amountCents <= 0 || !date) {
			toast.error("Informe a conta de origem, o valor e a data")
			return
		}
		setLoading(true)
		const result = await registerInvestmentContribution({
			planId: plan.id,
			fromAccountId,
			amount: parsed,
			date: dateFromInput(date),
			description: description || undefined,
		})
		setLoading(false)
		if (!result.success) {
			toast.error(result.error)
			return
		}
		toast.success(
			result.confirmed
				? `Aporte registrado em ${plan.name}`
				: `Aporte agendado em ${plan.name}`,
		)
		if (result.warning) toast.warning(result.warning)
		onSuccess()
		onClose()
	}

	return (
		<Modal isOpen onClose={onClose} size="lg" scrollBehavior="inside">
			<ModalContent>
				<ModalHeader className="flex flex-col gap-0.5">
					<span>Aportar em {plan.name}</span>
					<span className="text-xs font-normal text-slate-500">
						Destino: {plan.account.name}
					</span>
				</ModalHeader>
				<ModalBody className="gap-4">
					<Select
						label="Conta de origem"
						size="sm"
						selectedKeys={fromAccountId ? [fromAccountId] : []}
						onSelectionChange={(keys) =>
							setFromAccountId(String(Array.from(keys)[0] ?? ""))
						}
						isRequired
						description={
							source
								? `Saldo atual: ${formatCurrency(source.currentBalance)}`
								: undefined
						}
					>
						{sourceAccounts.map((account) => (
							<SelectItem key={account.id} textValue={account.name}>
								{account.name}
							</SelectItem>
						))}
					</Select>

					<div className="space-y-2">
						<Input
							label="Valor do aporte"
							size="sm"
							type="number"
							startContent={<span className="text-sm text-gray-500">R$</span>}
							value={amount}
							onValueChange={setAmount}
							isRequired
							autoFocus
						/>
						<div className="flex flex-wrap gap-2">
							{suggestions.map((suggestion) => (
								<button
									key={suggestion.label}
									type="button"
									onClick={() => setAmount(String(suggestion.cents / 100))}
									className="rounded-full border border-slate-200 px-3 py-1 text-xs hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
								>
									{suggestion.label}: {formatCurrency(suggestion.cents)}
								</button>
							))}
						</div>
					</div>

					<Input
						label="Data"
						size="sm"
						type="date"
						value={date}
						onValueChange={setDate}
						isRequired
						description={
							isFuture
								? "Data futura: o aporte fica agendado e só entra no saldo do plano quando for confirmado."
								: undefined
						}
					/>
					<Input
						label="Descrição (opcional)"
						size="sm"
						placeholder={`Aporte - ${plan.name}`}
						value={description}
						onValueChange={setDescription}
					/>

					<div className="space-y-1 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/50">
						<div className="flex items-center justify-between">
							<span className="text-slate-500">Saldo do plano</span>
							<span className="font-medium">
								{formatCurrency(progress.balance)} →{" "}
								{formatCurrency(balanceAfter)}
							</span>
						</div>
						{percentAfter !== null && progress.targetAmount && (
							<div className="flex items-center justify-between">
								<span className="text-slate-500">
									Meta de {formatCurrency(progress.targetAmount)}
								</span>
								<span className="font-medium">
									{progress.progressPercent.toFixed(1)}% →{" "}
									{percentAfter.toFixed(1)}%
								</span>
							</div>
						)}
						<div className="flex items-center justify-between">
							<span className="text-slate-500">Aportado neste mês</span>
							<span className="font-medium">
								{formatCurrency(progress.monthContributions)} de{" "}
								{formatCurrency(progress.plannedMonthly)}
							</span>
						</div>
						{isFuture && (
							<Chip size="sm" variant="flat" color="warning">
								Agendado
							</Chip>
						)}
					</div>
				</ModalBody>
				<ModalFooter>
					<Button variant="flat" onPress={onClose}>
						Cancelar
					</Button>
					<Button color="primary" onPress={handleSubmit} isLoading={loading}>
						{isFuture ? "Agendar aporte" : "Registrar aporte"}
					</Button>
				</ModalFooter>
			</ModalContent>
		</Modal>
	)
}
