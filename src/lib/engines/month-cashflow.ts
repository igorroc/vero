/**
 * Saldo em conta dia a dia de um mês: o que já aconteceu (confirmado) e a
 * previsão com os lançamentos planejados e parcelas de dívida. Investimentos
 * ficam fora do saldo. Motor puro, em centavos.
 */
import { addDays, formatDateISO, startOfDay, type Cents } from "@/types/finance"

export interface MonthCashflowInput {
	year: number
	/** 1 a 12. */
	month: number
	today: Date
	/** Saldo confirmado de hoje nas contas que não são de investimento. */
	currentBalance: Cents
	accounts: Array<{ id: string; type: "BANK" | "CASH" | "INVESTMENT" }>
	/** Do início do mês (ou dos atrasados) até o fim do mês exibido. */
	events: Array<{
		description: string
		amount: Cents
		type: "INCOME" | "EXPENSE" | "INVESTMENT" | "TRANSFER"
		status: "PLANNED" | "CONFIRMED" | "SKIPPED"
		date: Date
		accountId: string
		destinationAccountId?: string | null
	}>
	installments: Array<{ description: string; amount: Cents; dueDate: Date }>
	safetyBuffer: Cents
}

export interface MonthCashflowEntry {
	description: string
	/** Efeito no saldo em conta: positivo entra, negativo sai. */
	amount: Cents
	planned: boolean
	/** Muda o saldo em conta, mas não é entrada nem saída de dinheiro. */
	transfer: boolean
}

export interface MonthCashflowDay {
	dateKey: string
	/** Saldo realizado, até hoje. */
	actual: Cents | null
	/** Saldo previsto, de hoje em diante. */
	forecast: Cents | null
	entries: MonthCashflowEntry[]
}

export interface MonthCashflow {
	days: MonthCashflowDay[]
	received: Cents
	spent: Cents
	toReceive: Cents
	toSpend: Cents
	/** Saldo previsto no último dia; null em mês que já terminou. */
	endBalance: Cents | null
	/**
	 * Quanto dá para gastar a mais sem o saldo ficar abaixo da reserva em nenhum
	 * dia previsto do mês. Negativo é quanto falta. Null em mês encerrado.
	 */
	usable: Cents | null
	lowestDateKey: string | null
	safetyBuffer: Cents
}

/**
 * Limites e marcas do eixo de valores: acompanha o menor e o maior valor com
 * uma folga pequena, sem estender até a próxima marca redonda.
 */
export function buildValueScale(values: Cents[]): {
	domain: [Cents, Cents]
	ticks: Cents[]
} {
	const min = Math.min(0, ...values)
	const max = Math.max(0, ...values)
	const range = max - min || 10000
	const padding = Math.round(range * 0.05)
	const domain: [Cents, Cents] = [min < 0 ? min - padding : 0, max + padding]

	const rough = range / 4
	const magnitude = 10 ** Math.floor(Math.log10(rough))
	const step =
		[1, 2, 2.5, 5, 10].find((factor) => factor * magnitude >= rough)! *
		magnitude

	const ticks: Cents[] = []
	for (let i = Math.ceil(domain[0] / step); i * step <= domain[1]; i++) {
		ticks.push(i * step || 0) // evita -0
	}
	return { domain, ticks }
}

export function buildMonthCashflow(input: MonthCashflowInput): MonthCashflow {
	const today = startOfDay(input.today)
	const todayKey = formatDateISO(today)
	const monthStart = new Date(Date.UTC(input.year, input.month - 1, 1))
	const monthEnd = new Date(Date.UTC(input.year, input.month, 0))
	const startKey = formatDateISO(monthStart)
	const endKey = formatDateISO(monthEnd)

	const types = new Map(
		input.accounts.map((account) => [account.id, account.type]),
	)
	const isCash = (id: string | null | undefined) => {
		const type = id ? types.get(id) : undefined
		return type !== undefined && type !== "INVESTMENT"
	}

	const actual: Array<MonthCashflowEntry & { dateKey: string }> = []
	const pending: Array<MonthCashflowEntry & { dateKey: string }> = []

	for (const event of input.events) {
		if (event.status === "SKIPPED") continue
		const fromCash = isCash(event.accountId)
		let effect = fromCash ? event.amount : 0
		if (event.type === "TRANSFER" && isCash(event.destinationAccountId)) {
			effect -= event.amount
		}
		if (effect === 0) continue

		const dateKey = formatDateISO(startOfDay(event.date))
		const planned = event.status === "PLANNED" || dateKey > todayKey
		const entry = {
			description: event.description,
			amount: effect,
			planned,
			transfer: event.type === "TRANSFER",
			dateKey,
		}
		if (!planned) {
			actual.push(entry)
			continue
		}
		// A previsão não conta com resgate de investimento nem com receita atrasada.
		const isRedemption = event.type === "TRANSFER" && !fromCash
		const isLateIncome = effect > 0 && dateKey <= todayKey
		if (!isRedemption && !isLateIncome) pending.push(entry)
	}
	for (const installment of input.installments) {
		pending.push({
			description: installment.description,
			amount: -installment.amount,
			planned: true,
			transfer: false,
			dateKey: formatDateISO(startOfDay(installment.dueDate)),
		})
	}

	// O que está atrasado ou vence hoje ainda vai sair: cai no dia seguinte.
	const tomorrowKey = formatDateISO(addDays(today, 1))
	const scheduled = pending.map((entry) => ({
		...entry,
		dateKey: entry.dateKey <= todayKey ? tomorrowKey : entry.dateKey,
	}))

	const total = (entries: MonthCashflowEntry[]) =>
		entries.reduce((sum, entry) => sum + entry.amount, 0)

	const days: MonthCashflowDay[] = []
	for (let date = monthStart; date <= monthEnd; date = addDays(date, 1)) {
		const dateKey = formatDateISO(date)
		const entries = [...actual, ...scheduled].filter(
			(entry) => entry.dateKey === dateKey,
		)
		days.push({
			dateKey,
			actual:
				dateKey <= todayKey
					? input.currentBalance -
						total(
							actual.filter(
								(entry) => entry.dateKey > dateKey && entry.dateKey <= todayKey,
							),
						)
					: null,
			forecast:
				dateKey >= todayKey
					? input.currentBalance +
						total(scheduled.filter((entry) => entry.dateKey <= dateKey))
					: null,
			entries: entries.map(({ description, amount, planned, transfer }) => ({
				description,
				amount,
				planned,
				transfer,
			})),
		})
	}

	// Transferências ficam fora dos totais de entradas e saídas.
	const inMonth = (entry: { dateKey: string; transfer: boolean }) =>
		!entry.transfer && entry.dateKey >= startKey && entry.dateKey <= endKey
	const incomes = (entries: MonthCashflowEntry[]) =>
		total(entries.filter((entry) => entry.amount > 0))
	const outflows = (entries: MonthCashflowEntry[]) =>
		0 - total(entries.filter((entry) => entry.amount < 0))

	let lowest: MonthCashflowDay | null = null
	for (const day of days) {
		if (day.forecast === null) continue
		if (!lowest || day.forecast < (lowest.forecast as Cents)) lowest = day
	}

	return {
		days,
		received: incomes(actual.filter(inMonth)),
		spent: outflows(actual.filter(inMonth)),
		toReceive: incomes(scheduled.filter(inMonth)),
		toSpend: outflows(scheduled.filter(inMonth)),
		endBalance: days[days.length - 1]?.forecast ?? null,
		usable: lowest ? (lowest.forecast as Cents) - input.safetyBuffer : null,
		lowestDateKey: lowest?.dateKey ?? null,
		safetyBuffer: input.safetyBuffer,
	}
}
