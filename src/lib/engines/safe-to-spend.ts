/**
 * "Quanto posso gastar até o próximo salário sem mexer no que está investido?"
 *
 * Motor puro e determinístico, em centavos:
 *
 *   livre = saldo em conta - contas a pagar - parcelas de dívida
 *           - aportes agendados - aportes dos planos ainda não feitos - reserva
 *
 * O saldo investido nunca entra na conta, nem resgates planejados. A janela vai
 * de hoje até a véspera da próxima receita; o que vence no dia do salário é pago
 * por ele. Despesas planejadas atrasadas continuam reservadas.
 */
import {
	getMonthlyEquivalent,
	type InvestmentPlanFrequency,
} from "@/lib/engines/investment-plan"
import { addDays, endOfMonth, startOfDay, type Cents } from "@/types/finance"

export interface SafeToSpendAccount {
	id: string
	type: "BANK" | "CASH" | "INVESTMENT"
}

export interface SafeToSpendEvent {
	description: string
	/** Sinal do banco: receitas positivas, saídas negativas. */
	amount: Cents
	type: "INCOME" | "EXPENSE" | "INVESTMENT" | "TRANSFER"
	status: "PLANNED" | "CONFIRMED" | "SKIPPED"
	priority: "REQUIRED" | "IMPORTANT" | "OPTIONAL"
	date: Date
	accountId: string
	destinationAccountId?: string | null
}

export interface SafeToSpendInstallment {
	creditor: string
	amount: Cents // positive
	dueDate: Date
}

export interface SafeToSpendPlan {
	accountId: string
	amount: Cents // positive
	frequency: InvestmentPlanFrequency
	dayOfExecution: number
	startDate: Date
	endDate: Date | null
	isActive: boolean
	goalReached: boolean
}

export interface SafeToSpendInput {
	today: Date
	/** Saldo confirmado das contas que não são de investimento. */
	cashBalance: Cents
	accounts: SafeToSpendAccount[]
	events: SafeToSpendEvent[]
	installments: SafeToSpendInstallment[]
	plans: SafeToSpendPlan[]
	safetyBuffer: Cents
}

export interface SafeToSpendItem {
	description: string
	amount: Cents // positive
	date: Date
	overdue: boolean
}

export interface SafeToSpendResult {
	/** Dia em que o dinheiro novo chega (fora da janela). */
	until: Date
	horizonSource: "NEXT_INCOME" | "END_OF_MONTH"
	nextIncome: { description: string; amount: Cents; date: Date } | null
	days: number
	cashBalance: Cents
	bills: Cents
	debtInstallments: Cents
	scheduledInvestments: Cents
	planContributions: Cents
	safetyBuffer: Cents
	/** Pode ser negativo: é quanto falta. */
	available: Cents
	perDay: Cents
	perWeek: Cents
	billItems: SafeToSpendItem[]
	/** Despesas opcionais da janela, candidatas a adiar. */
	postponable: SafeToSpendItem[]
	/** Receitas com data de hoje ou anterior ainda não confirmadas (não somadas). */
	unconfirmedIncomes: SafeToSpendItem[]
	/** Resgates planejados na janela, deliberadamente não somados. */
	ignoredRedemptions: Cents
}

const DAY_MS = 86_400_000

function sum(items: Array<{ amount: Cents }>): Cents {
	return items.reduce((total, item) => total + item.amount, 0)
}

function isSameMonth(a: Date, b: Date): boolean {
	return (
		a.getUTCFullYear() === b.getUTCFullYear() &&
		a.getUTCMonth() === b.getUTCMonth()
	)
}

/** Quanto o plano pede no mês: o mês atual inteiro, os seguintes só até `until`. */
function planAmountForMonth(
	plan: SafeToSpendPlan,
	monthStart: Date,
	today: Date,
	until: Date,
): Cents {
	const start = startOfDay(plan.startDate)
	if (!plan.isActive || plan.goalReached || start >= until) return 0
	if (start > endOfMonth(monthStart)) return 0
	const firstRelevantDay = monthStart > today ? monthStart : today
	if (plan.endDate && startOfDay(plan.endDate) < firstRelevantDay) return 0

	if (isSameMonth(monthStart, today)) {
		return getMonthlyEquivalent(plan.amount, plan.frequency)
	}
	const lastDay = endOfMonth(monthStart).getUTCDate()
	if (plan.frequency === "MONTHLY") {
		const execution = addDays(
			monthStart,
			Math.min(plan.dayOfExecution, lastDay) - 1,
		)
		return execution < until ? plan.amount : 0
	}
	if (plan.frequency === "YEARLY") return 0
	const daysInWindow = Math.min(
		lastDay,
		Math.round((until.getTime() - monthStart.getTime()) / DAY_MS),
	)
	const interval = plan.frequency === "WEEKLY" ? 7 : 14
	return Math.ceil(daysInWindow / interval) * plan.amount
}

export function calculateSafeToSpend(
	input: SafeToSpendInput,
): SafeToSpendResult {
	const today = startOfDay(input.today)
	const accountTypes = new Map(
		input.accounts.map((account) => [account.id, account.type]),
	)
	const isCash = (id: string | null | undefined) => {
		const type = id ? accountTypes.get(id) : undefined
		return type !== undefined && type !== "INVESTMENT"
	}
	const isInvestment = (id: string | null | undefined) =>
		Boolean(id) && accountTypes.get(id as string) === "INVESTMENT"

	const events = input.events
		.filter((event) => event.status !== "SKIPPED")
		.map((event) => ({ ...event, date: startOfDay(event.date) }))

	const nextIncomeEvent =
		events
			.filter(
				(event) =>
					event.type === "INCOME" &&
					event.amount > 0 &&
					event.date > today &&
					isCash(event.accountId),
			)
			.sort((a, b) => a.date.getTime() - b.date.getTime())[0] ?? null
	const until = nextIncomeEvent
		? nextIncomeEvent.date
		: addDays(startOfDay(endOfMonth(today)), 1)
	const days = Math.max(
		1,
		Math.round((until.getTime() - today.getTime()) / DAY_MS),
	)

	// Planejado conta mesmo atrasado; confirmado só conta se a data é futura,
	// porque até hoje ele já está no saldo.
	const pending = events.filter(
		(event) =>
			event.date < until &&
			(event.status === "PLANNED" || event.date > today),
	)
	const toItem = (event: (typeof events)[number]): SafeToSpendItem => ({
		description: event.description,
		amount: Math.abs(event.amount),
		date: event.date,
		overdue: event.date < today,
	})

	const expenses = pending.filter(
		(event) =>
			event.type === "EXPENSE" &&
			event.amount < 0 &&
			isCash(event.accountId),
	)
	const billItems = expenses
		.map(toItem)
		.sort((a, b) => a.date.getTime() - b.date.getTime())

	const isContribution = (event: (typeof events)[number]) =>
		event.type === "TRANSFER" &&
		isCash(event.accountId) &&
		isInvestment(event.destinationAccountId)
	const isLooseInvestment = (event: (typeof events)[number]) =>
		event.type === "INVESTMENT" && event.amount < 0 && isCash(event.accountId)

	const scheduledInvestments = sum(
		pending
			.filter((event) => isContribution(event) || isLooseInvestment(event))
			.map(toItem),
	)
	const ignoredRedemptions = sum(
		pending
			.filter(
				(event) =>
					event.type === "TRANSFER" &&
					isInvestment(event.accountId) &&
					isCash(event.destinationAccountId),
			)
			.map(toItem),
	)

	// Aportes dos planos que ainda não viraram lançamento, mês a mês.
	let planContributions = 0
	for (
		let monthStart = new Date(
			Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1),
		);
		monthStart < until;
		monthStart = new Date(
			Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 1),
		)
	) {
		const requiredByAccount = new Map<string, Cents>()
		for (const plan of input.plans) {
			const amount = planAmountForMonth(plan, monthStart, today, until)
			if (amount === 0) continue
			requiredByAccount.set(
				plan.accountId,
				(requiredByAccount.get(plan.accountId) ?? 0) + amount,
			)
		}
		const monthEvents = events.filter((event) =>
			isSameMonth(event.date, monthStart),
		)
		let missing = 0
		for (const [accountId, required] of requiredByAccount) {
			const done = monthEvents
				.filter(
					(event) =>
						isContribution(event) &&
						event.destinationAccountId === accountId,
				)
				.reduce((total, event) => total + Math.abs(event.amount), 0)
			missing += Math.max(0, required - done)
		}
		// Lançamentos do tipo investimento não dizem o destino: abatem do total.
		const loose = monthEvents
			.filter(isLooseInvestment)
			.reduce((total, event) => total + Math.abs(event.amount), 0)
		planContributions += Math.max(0, missing - loose)
	}

	const installments = input.installments.filter(
		(installment) => startOfDay(installment.dueDate) < until,
	)
	const bills = sum(billItems)
	const debtInstallments = sum(installments)
	const available =
		input.cashBalance -
		bills -
		debtInstallments -
		scheduledInvestments -
		planContributions -
		input.safetyBuffer
	const spendable = Math.max(0, available)

	return {
		until,
		horizonSource: nextIncomeEvent ? "NEXT_INCOME" : "END_OF_MONTH",
		nextIncome: nextIncomeEvent
			? {
					description: nextIncomeEvent.description,
					amount: nextIncomeEvent.amount,
					date: nextIncomeEvent.date,
				}
			: null,
		days,
		cashBalance: input.cashBalance,
		bills,
		debtInstallments,
		scheduledInvestments,
		planContributions,
		safetyBuffer: input.safetyBuffer,
		available,
		perDay: Math.floor(spendable / days),
		perWeek: Math.floor((spendable * Math.min(7, days)) / days),
		billItems,
		postponable: expenses
			.filter((event) => event.priority === "OPTIONAL")
			.map(toItem),
		unconfirmedIncomes: events
			.filter(
				(event) =>
					event.type === "INCOME" &&
					event.status === "PLANNED" &&
					event.amount > 0 &&
					event.date <= today &&
					isCash(event.accountId),
			)
			.map(toItem),
		ignoredRedemptions,
	}
}
