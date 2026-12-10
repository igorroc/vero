/**
 * Tools do fluxo de lançamento, inclusive as que ALTERAM dados. Ficam fora de `chatTools` de propósito: só o chat
 * web (sessão logada) as recebe; o servidor MCP e o `ask_vero` usam tokens de
 * leitura.
 */
import { tool } from "ai"
import { z } from "zod"

import {
	createPlannedExpenses,
	findExistingExpenses,
} from "@/features/events/create-planned-expenses"
import type { ExistingExpense } from "@/lib/engines/planned-expenses"
import { formatCurrency } from "@/types/finance"

function formatDay(date: Date): string {
	return date.toLocaleDateString("pt-BR", { timeZone: "UTC" })
}

function describeSimilar(similar: ExistingExpense[]): string {
	return similar
		.map(
			(expense) =>
				`"${expense.description}" ${formatCurrency(Math.abs(expense.amount))} em ${formatDay(expense.date)} (${expense.status === "CONFIRMED" ? "pago" : "planejado"})`,
		)
		.join("; ")
}

const categoryNameSchema = z
	.string()
	.describe("Nome exato da categoria, como apareceu na conversa.")
const amountSchema = z
	.number()
	.int()
	.positive()
	.describe("Valor em centavos (R$ 915,00 = 91500).")

export const chatWriteTools = {
	check_existing_expenses: tool({
		description:
			"Procura lançamentos já existentes parecidos (mesma categoria, valor ou nome próximos) com cada conta que se pretende lançar. Use SEMPRE antes de perguntar as datas e sempre que a pessoa pedir para verificar se algo já foi registrado. Não altera nada. O campo answer é a resposta pronta.",
		inputSchema: z.object({
			expenses: z
				.array(
					z.object({
						categoryName: categoryNameSchema,
						amountCents: amountSchema,
					}),
				)
				.min(1)
				.max(30),
		}),
		execute: async ({ expenses }) => {
			const result = await findExistingExpenses(expenses)
			if (!result.success) return { error: result.error }
			const found = result.items
				.filter((item) => item.similar.length > 0)
				.map(
					(item) =>
						`- ${item.categoryName} (${formatCurrency(item.amountCents)}): já há ${describeSimilar(item.similar)}`,
				)
			const missing = result.items
				.filter((item) => item.similar.length === 0)
				.map(
					(item) =>
						`- ${item.categoryName}: ${formatCurrency(item.amountCents)}`,
				)
			return {
				answer: [
					...(found.length > 0
						? [`Parece que já estão lançadas:\n\n${found.join("\n")}`]
						: []),
					missing.length > 0
						? `Não encontrei nada parecido para:\n\n${missing.join("\n")}`
						: "Todas têm algo parecido já lançado.",
				].join("\n\n"),
			}
		},
	}),

	create_planned_expenses: tool({
		description:
			"Cria despesas PLANEJADAS no Vero. Chame SOMENTE depois que a pessoa pediu para lançar e informou o dia de cada despesa nesta conversa. Nunca invente datas ou valores. Mande todas de uma vez. Se o retorno pedir a conta, pergunte qual das listadas e chame de novo com accountName. O campo answer é a confirmação pronta.",
		inputSchema: z.object({
			expenses: z
				.array(
					z.object({
						categoryName: categoryNameSchema,
						amountCents: amountSchema,
						date: z.string().describe("Data de vencimento YYYY-MM-DD."),
						description: z.string().max(120).optional(),
						allowSimilar: z
							.boolean()
							.optional()
							.describe(
								"true SOMENTE se a pessoa viu o lançamento parecido e disse para criar mesmo assim.",
							),
					}),
				)
				.min(1)
				.max(30),
			accountName: z
				.string()
				.optional()
				.describe("Conta de onde sai o dinheiro, se a pessoa informou."),
		}),
		execute: async ({ expenses, accountName }) => {
			const result = await createPlannedExpenses(expenses, accountName)
			if (!result.success) {
				return { error: result.error, accounts: result.accounts }
			}
			const created = result.toCreate.map(
				(entry) =>
					`- ${entry.description}: ${formatCurrency(-entry.amount)} em ${formatDay(entry.date)}`,
			)
			const similar = result.needsConfirmation.map(
				(item) =>
					`- ${item.categoryName} ${formatCurrency(item.amountCents)} em ${formatDay(item.date)}: já há ${describeSimilar(item.similar)}`,
			)
			const rejected = result.rejected.map(
				(item) => `- ${item.categoryName}: ${item.reason}`,
			)
			return {
				answer: [
					created.length > 0
						? `Lancei como planejado na conta ${result.accountName}:\n\n${created.join("\n")}`
						: "Não criei nenhum lançamento.",
					...(similar.length > 0
						? [
								`Segurei estas para não duplicar:\n\n${similar.join("\n")}\n\nSe alguma for outra despesa, me diga qual que eu lanço mesmo assim.`,
							]
						: []),
					...(rejected.length > 0
						? [`Não lancei:\n\n${rejected.join("\n")}`]
						: []),
				].join("\n\n"),
			}
		},
	}),
}
