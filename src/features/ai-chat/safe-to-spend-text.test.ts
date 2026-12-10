import { describe, expect, it } from "vitest"

import { calculateSafeToSpend } from "@/lib/engines/safe-to-spend"

import {
	formatPurchaseForChat,
	formatSafeToSpendForChat,
} from "./safe-to-spend-text"
import { sanitizeAssistantReply } from "./text"

const data = {
	...calculateSafeToSpend({
		today: new Date("2026-12-10T00:00:00Z"),
		cashBalance: 500000,
		accounts: [{ id: "bank", type: "BANK" }],
		events: [
			{
				description: "Salário",
				amount: 800000,
				type: "INCOME",
				status: "PLANNED",
				priority: "REQUIRED",
				date: new Date("2026-12-30T00:00:00Z"),
				accountId: "bank",
			},
			{
				description: "Fatura do cartão",
				amount: -230000,
				type: "EXPENSE",
				status: "PLANNED",
				priority: "REQUIRED",
				date: new Date("2026-12-15T00:00:00Z"),
				accountId: "bank",
			},
		],
		installments: [],
		plans: [],
		safetyBuffer: 50000,
	}),
	investedBalance: 2000000,
	unrecordedBudget: [],
}

describe("formatSafeToSpendForChat", () => {
	const text = formatSafeToSpendForChat(data)

	it("traz o número, o prazo e a composição", () => {
		expect(text).toMatch(/R\$\s?2\.200,00 até 29\/12\/2026/)
		expect(text).toMatch(/R\$\s?110,00 por dia, 20 dias/)
		expect(text).toMatch(/Contas a pagar \| R\$\s?2\.300,00/)
		expect(text).toMatch(/Reserva de segurança \| R\$\s?500,00/)
		expect(text).toMatch(/investido \(R\$\s?20\.000,00\) não entra/)
		expect(text).not.toMatch(/Parcelas de dívida/)
	})

	it("passa intacto pela sanitização da resposta", () => {
		expect(sanitizeAssistantReply(text)).toBe(text)
	})
})

describe("alerta de orçado e não lançado", () => {
	const withCard = {
		...data,
		unrecordedBudget: [{ categoryName: "Fatura do cartão", amount: 300000 }],
	}

	it("abre a resposta avisando o que falta lançar e o impacto", () => {
		const text = formatSafeToSpendForChat(withCard)
		expect(text.startsWith("**Atenção:**")).toBe(true)
		expect(text).toMatch(/Fatura do cartão: R\$\s?3\.000,00/)
		expect(text).toMatch(/faltam R\$\s?800,00/)
		expect(sanitizeAssistantReply(text)).toBe(text)
	})

	it("não diz que a compra cabe se o orçado pendente não deixa", () => {
		expect(formatPurchaseForChat(withCard, 100000)).toMatch(
			/\*\*arriscado\*\*.*faltariam R\$\s?1\.800,00/,
		)
	})
})

describe("formatPurchaseForChat", () => {
	it("diz se a compra cabe no valor livre", () => {
		expect(formatPurchaseForChat(data, 100000)).toMatch(
			/\*\*cabe\*\*\. Sobrariam R\$\s?1\.200,00/,
		)
		expect(formatPurchaseForChat(data, 300000)).toMatch(
			/\*\*não cabe\*\*\. Faltariam R\$\s?800,00/,
		)
	})
})
