/**
 * Texto determinístico do "quanto posso gastar" (puro, testável). A IA apenas
 * apresenta o que sai daqui: nenhuma conta com dinheiro fica com o modelo.
 */
import type { SafeToSpendData } from "@/features/safe-to-spend/get-safe-to-spend"
import { addDays, formatCurrency, type Cents } from "@/types/finance"

function formatDay(date: Date): string {
	return date.toLocaleDateString("pt-BR", { timeZone: "UTC" })
}

function totalUnrecorded(data: Pick<SafeToSpendData, "unrecordedBudget">) {
	return data.unrecordedBudget.reduce((total, item) => total + item.amount, 0)
}

function formatBudgetAlert(data: SafeToSpendData): string | null {
	const total = totalUnrecorded(data)
	if (total === 0) return null
	const remaining = data.available - total
	const items = data.unrecordedBudget
		.map((item) => `- ${item.categoryName}: ${formatCurrency(item.amount)}`)
		.join("\n")
	const impact =
		remaining >= 0
			? `Se você ainda for pagar tudo isso, o valor livre cai para **${formatCurrency(remaining)}**.`
			: `Se você ainda for pagar tudo isso, não sobra nada: **faltam ${formatCurrency(-remaining)}**.`
	return `**Atenção:** seu orçamento do mês tem ${formatCurrency(total)} que ainda não foram lançados e não estão descontados abaixo:\n\n${items}\n\n${impact} Lance essas despesas como planejadas para o cálculo ficar exato.`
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

	const alert = formatBudgetAlert(data)

	return [...(alert ? [alert] : []), headline, horizon, table, ...notes].join(
		"\n\n",
	)
}

/** Resultado de "posso comprar X?" sobre o valor livre. */
export function formatPurchaseForChat(
	data: Pick<SafeToSpendData, "available" | "days" | "unrecordedBudget">,
	purchaseCents: Cents,
): string {
	const remaining = data.available - purchaseCents
	if (remaining < 0) {
		return `Compra de ${formatCurrency(purchaseCents)}: **não cabe**. Faltariam ${formatCurrency(-remaining)} sem mexer nos investimentos.`
	}
	const unrecorded = totalUnrecorded(data)
	if (remaining < unrecorded) {
		return `Compra de ${formatCurrency(purchaseCents)}: **arriscado**. Cabe no saldo de hoje, mas há ${formatCurrency(unrecorded)} orçados e ainda não lançados; pagando tudo, faltariam ${formatCurrency(unrecorded - remaining)}.`
	}
	return `Compra de ${formatCurrency(purchaseCents)}: **cabe**. Sobrariam ${formatCurrency(remaining)} (${formatCurrency(Math.floor(remaining / data.days))} por dia).`
}
