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
}

export interface PlannedExpenseContext {
	today: Date
	categories: Array<{
		id: string
		name: string
		groupId: string
		groupType: "INCOME" | "ESSENTIAL" | "LIFESTYLE" | "INVESTMENT"
	}>
	/** Lançamentos já existentes, para não duplicar. */
	existing: Array<{ categoryId: string | null; amount: Cents; date: Date }>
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
}

function normalize(value: string): string {
	return value
		.normalize("NFD")
		.replace(/\p{Diacritic}/gu, "")
		.trim()
		.toLowerCase()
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
	const plan: PlannedExpensePlan = { toCreate: [], rejected: [] }
	const known = [...context.existing]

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
		const month = date.toISOString().slice(0, 7)
		const duplicated = known.some(
			(event) =>
				event.categoryId === category.id &&
				Math.abs(event.amount) === request.amountCents &&
				event.date.toISOString().slice(0, 7) === month,
		)
		if (duplicated) {
			reject("já existe um lançamento com esse valor nessa categoria no mês")
			continue
		}
		const entry = {
			categoryId: category.id,
			description: request.description?.trim() || category.name,
			amount: -request.amountCents,
			date,
		}
		plan.toCreate.push(entry)
		known.push(entry)
	}

	return plan
}
