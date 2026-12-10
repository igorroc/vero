/**
 * Valida um pedido de lançamento de despesas planejadas em lote (feito pelo
 * chat) e resolve nomes para ids. Motor puro, em centavos.
 */
import { addDays, type Cents } from "@/types/finance"

export interface PlannedExpenseRequest {
	categoryName: string
	amountCents: Cents // positive
	/** YYYY-MM-DD */
	date: string
	description?: string
	/** A pessoa já viu o lançamento parecido e quer criar mesmo assim. */
	allowSimilar?: boolean
}

export interface ExistingExpense {
	categoryId: string | null
	description: string
	amount: Cents
	date: Date
	status: "PLANNED" | "CONFIRMED" | "SKIPPED"
}

export interface PlannedExpenseContext {
	today: Date
	categories: Array<{
		id: string
		name: string
		groupId: string
		groupType: "INCOME" | "ESSENTIAL" | "LIFESTYLE" | "INVESTMENT"
	}>
	/** Despesas já existentes, para não duplicar. */
	existing: ExistingExpense[]
}

export interface PlannedExpense {
	categoryId: string
	description: string
	amount: Cents // negative
	date: Date
}

export interface PlannedExpensePlan {
	toCreate: PlannedExpense[]
	rejected: Array<{ categoryName: string; reason: string }>
	/** Não criadas porque há algo parecido: a pessoa precisa decidir. */
	needsConfirmation: Array<{
		categoryName: string
		amountCents: Cents
		date: Date
		similar: ExistingExpense[]
	}>
}

function normalize(value: string): string {
	return value
		.normalize("NFD")
		.replace(/\p{Diacritic}/gu, "")
		.trim()
		.toLowerCase()
}

const DAY_MS = 86_400_000

function significantWords(value: string): string[] {
	return normalize(value)
		.split(/[^a-z0-9]+/)
		.filter((word) => word.length >= 4)
}

/**
 * Despesas que podem ser a mesma que se quer lançar:
 * - mesma categoria no mesmo mês (qualquer valor) ou a até 7 dias;
 * - valor até 5% diferente, a até 7 dias, com uma palavra em comum no nome;
 * - valor idêntico a até 3 dias, mesmo com outro nome e categoria.
 * Sem data definida, "perto" significa no mês atual.
 */
export function findSimilarExpenses(
	candidate: {
		categoryId: string | null
		name: string
		amountCents: Cents
		date: Date | null
	},
	existing: ExistingExpense[],
	today: Date,
): ExistingExpense[] {
	const month = (date: Date) => date.toISOString().slice(0, 7)
	const words = new Set(significantWords(candidate.name))

	return existing.filter((expense) => {
		if (expense.status === "SKIPPED") return false
		const sameMonth = month(expense.date) === month(candidate.date ?? today)
		// Compara dias de calendário, ignorando o horário gravado.
		const days = candidate.date
			? Math.abs(
					Math.floor(expense.date.getTime() / DAY_MS) -
						Math.floor(candidate.date.getTime() / DAY_MS),
				)
			: null
		const within = (limit: number) =>
			days === null ? sameMonth : days <= limit

		if (
			candidate.categoryId !== null &&
			expense.categoryId === candidate.categoryId
		) {
			return sameMonth || within(7)
		}
		const difference = Math.abs(
			Math.abs(expense.amount) - candidate.amountCents,
		)
		if (difference === 0 && within(3)) return true
		return (
			difference * 20 <= candidate.amountCents &&
			within(7) &&
			significantWords(expense.description).some((word) => words.has(word))
		)
	})
}

/** Meio-dia UTC: o dia não muda ao ser exibido no fuso do Brasil. */
function parseDay(value: string): Date | null {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
	const date = new Date(`${value}T12:00:00Z`)
	if (Number.isNaN(date.getTime())) return null
	// Recusa datas que "transbordam", como 31/02.
	return date.toISOString().startsWith(value) ? date : null
}

export function planExpenseEntries(
	requests: PlannedExpenseRequest[],
	context: PlannedExpenseContext,
): PlannedExpensePlan {
	const plan: PlannedExpensePlan = {
		toCreate: [],
		rejected: [],
		needsConfirmation: [],
	}

	for (const request of requests) {
		const reject = (reason: string) =>
			plan.rejected.push({ categoryName: request.categoryName, reason })

		const matches = context.categories.filter(
			(category) =>
				(category.groupType === "ESSENTIAL" ||
					category.groupType === "LIFESTYLE") &&
				normalize(category.name) === normalize(request.categoryName),
		)
		if (matches.length === 0) {
			reject("não encontrei uma categoria de despesa com esse nome")
			continue
		}
		if (matches.length > 1) {
			reject("há mais de uma categoria com esse nome; lance pela tela")
			continue
		}
		const category = matches[0]
		if (category.groupId === "debts") {
			reject("pagamentos de dívida são registrados na tela de Dívidas")
			continue
		}
		if (!Number.isInteger(request.amountCents) || request.amountCents <= 0) {
			reject("valor inválido")
			continue
		}
		const date = parseDay(request.date)
		if (
			!date ||
			date < addDays(context.today, -31) ||
			date > addDays(context.today, 366)
		) {
			reject("data inválida ou muito distante")
			continue
		}
		const description = request.description?.trim() || category.name
		if (!request.allowSimilar) {
			const similar = findSimilarExpenses(
				{
					categoryId: category.id,
					name: `${category.name} ${description}`,
					amountCents: request.amountCents,
					date,
				},
				context.existing,
				context.today,
			)
			if (similar.length > 0) {
				plan.needsConfirmation.push({
					categoryName: category.name,
					amountCents: request.amountCents,
					date,
					similar,
				})
				continue
			}
			const repeated = plan.toCreate.some(
				(entry) =>
					entry.categoryId === category.id &&
					entry.amount === -request.amountCents &&
					entry.date.getTime() === date.getTime(),
			)
			if (repeated) {
				reject("veio repetida no mesmo pedido")
				continue
			}
		}
		plan.toCreate.push({
			categoryId: category.id,
			description,
			amount: -request.amountCents,
			date,
		})
	}

	return plan
}
