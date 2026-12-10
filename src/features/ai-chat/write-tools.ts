/**
 * Tools que ALTERAM dados. Ficam fora de `chatTools` de propósito: só o chat
 * web (sessão logada) as recebe; o servidor MCP e o `ask_vero` usam tokens de
 * leitura.
 */
import { tool } from "ai"
import { z } from "zod"

import { createPlannedExpenses } from "@/features/events/create-planned-expenses"
import { formatCurrency } from "@/types/finance"

export const chatWriteTools = {
	create_planned_expenses: tool({
		description:
			"Cria despesas PLANEJADAS no Vero. Chame SOMENTE depois que a pessoa pediu para lançar e informou o dia de cada despesa nesta conversa. Nunca invente datas ou valores. Mande todas de uma vez. Se o retorno pedir a conta, pergunte qual das listadas e chame de novo com accountName. O campo answer é a confirmação pronta.",
		inputSchema: z.object({
			expenses: z
				.array(
					z.object({
						categoryName: z
							.string()
							.describe("Nome exato da categoria, como apareceu na conversa."),
						amountCents: z
							.number()
							.int()
							.positive()
							.describe("Valor em centavos (R$ 915,00 = 91500)."),
						date: z.string().describe("Data de vencimento YYYY-MM-DD."),
						description: z.string().max(120).optional(),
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
					`- ${entry.description}: ${formatCurrency(-entry.amount)} em ${entry.date.toLocaleDateString("pt-BR", { timeZone: "UTC" })}`,
			)
			const rejected = result.rejected.map(
				(item) => `- ${item.categoryName}: ${item.reason}`,
			)
			return {
				answer: [
					created.length > 0
						? `Lancei como planejado na conta ${result.accountName}:\n\n${created.join("\n")}`
						: "Não criei nenhum lançamento.",
					...(rejected.length > 0
						? [`Não lancei:\n\n${rejected.join("\n")}`]
						: []),
				].join("\n\n"),
			}
		},
	}),
}
