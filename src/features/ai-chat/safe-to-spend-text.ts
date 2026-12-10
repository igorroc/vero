/**
 * Texto determinístico do "quanto posso gastar" (puro, testável). A IA apenas
 * apresenta o que sai daqui: nenhuma conta com dinheiro fica com o modelo.
 */
import type { SafeToSpendResult } from "@/lib/engines/safe-to-spend"
import { addDays, formatCurrency, type Cents } from "@/types/finance"

type SafeToSpendData = SafeToSpendResult & { investedBalance: Cents }

function formatDay(date: Date): string {
	return date.toLocaleDateString("pt-BR", { timeZone: "UTC" })
}

export function formatSafeToSpendForChat(data: SafeToSpendData): string {
	const lastDay = formatDay(addDays(data.until, -1))
	const daysLabel = data.days === 1 ? "1 dia" : `${data.days} dias`
	const headline =
		data.available >= 0
			? `Você pode gastar **${formatCurrency(data.available)} até ${lastDay}** (${formatCurrency(data.perDay)} por dia, ${daysLabel}).`
			: `Não há dinheiro livre até ${lastDay}: **faltam ${formatCurrency(-data.available)}**.`
	const horizon = data.nextIncome
		? `Próxima receita: ${data.nextIncome.description}, ${formatCurrency(data.nextIncome.amount)} em ${formatDay(data.nextIncome.date)}.`
		: "Não há próxima receita lançada, então a conta vai até o fim do mês. Lance seu salário como receita planejada para calcular até ele."

	const rows: Array<[string, Cents]> = [
		["Contas a pagar", data.bills],
		["Parcelas de dívida", data.debtInstallments],
		["Aportes agendados", data.scheduledInvestments],
		["Aportes dos planos ainda não lançados", data.planContributions],
		["Reserva de segurança", data.safetyBuffer],
	]
	const table = [
		"| Composição | Valor |",
		"| --- | --- |",
		`| Saldo em conta hoje | ${formatCurrency(data.cashBalance)} |`,
		...rows
			.filter(([, value]) => value > 0)
			.map(([label, value]) => `| (−) ${label} | ${formatCurrency(value)} |`),
		`| **Livre para gastar** | **${formatCurrency(data.available)}** |`,
	].join("\n")

	const notes = [
		`Seu saldo investido (${formatCurrency(data.investedBalance)}) não entra nessa conta.`,
	]
	const overdue = data.billItems.filter((item) => item.overdue)
	if (overdue.length > 0) {
		notes.push(
			`Incluí despesas atrasadas ainda não confirmadas: ${overdue.map((item) => `${item.description} (${formatCurrency(item.amount)}, ${formatDay(item.date)})`).join("; ")}. Se já foram pagas, confirme no app.`,
		)
	}
	if (data.unconfirmedIncomes.length > 0) {
		notes.push(
			`Não somei receitas ainda não confirmadas: ${data.unconfirmedIncomes.map((item) => `${item.description} (${formatCurrency(item.amount)}, ${formatDay(item.date)})`).join("; ")}. Se já caíram, confirme no app.`,
		)
	}
	if (data.ignoredRedemptions > 0) {
		notes.push(
			`Há resgate planejado de ${formatCurrency(data.ignoredRedemptions)} que não somei, para não contar com o dinheiro investido.`,
		)
	}
	if (data.available < 0 && data.postponable.length > 0) {
		notes.push(
			`Gastos opcionais que dá para adiar: ${data.postponable.map((item) => `${item.description} (${formatCurrency(item.amount)})`).join("; ")}.`,
		)
	}

	return [headline, horizon, table, ...notes].join("\n\n")
}

/** Resultado de "posso comprar X?" sobre o valor livre. */
export function formatPurchaseForChat(
	data: Pick<SafeToSpendResult, "available" | "days">,
	purchaseCents: Cents,
): string {
	const remaining = data.available - purchaseCents
	if (remaining < 0) {
		return `Compra de ${formatCurrency(purchaseCents)}: **não cabe**. Faltariam ${formatCurrency(-remaining)} sem mexer nos investimentos.`
	}
	return `Compra de ${formatCurrency(purchaseCents)}: **cabe**. Sobrariam ${formatCurrency(remaining)} (${formatCurrency(Math.floor(remaining / data.days))} por dia).`
}
