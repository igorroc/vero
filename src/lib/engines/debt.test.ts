import { describe, expect, it } from "vitest"
import {
	buildDebtInstallmentPlan,
	canRegisterDebtPayment,
	distributeRemainingDebt,
	planDebtPaymentChange,
	planDebtTotalChange,
	replanDebtInstallments,
} from "./debt"

describe("debt engine", () => {
	it("divides installments in cents and adjusts the final installment", () => {
		const plan = buildDebtInstallmentPlan(
			1000,
			3,
			new Date("2026-01-31T00:00:00Z"),
		)
		expect(plan.map((installment) => installment.plannedAmount)).toEqual([
			333, 333, 334,
		])
		expect(
			plan.map((installment) => installment.dueDate.toISOString().slice(0, 10)),
		).toEqual(["2026-01-31", "2026-02-28", "2026-03-31"])
	})

	it("redistributes the outstanding amount across open installments", () => {
		expect(distributeRemainingDebt(901, [{ id: "a" }, { id: "b" }])).toEqual([
			{ id: "a", plannedAmount: 450 },
			{ id: "b", plannedAmount: 451 },
		])
	})

	it("allows only one payment per installment", () => {
		expect(canRegisterDebtPayment(0)).toBe(true)
		expect(canRegisterDebtPayment(1)).toBe(false)
	})
})

const installment = (
	number: number,
	plannedAmount: number,
	payments: Array<{ id: string; amount: number }> = [],
) => ({ id: `i${number}`, number, plannedAmount, payments })

describe("replanDebtInstallments", () => {
	const replan = (
		totalAmount: number,
		list: Array<{
			number: number
			planned: number
			paid?: number[]
		}>,
	) =>
		replanDebtInstallments({
			totalAmount,
			installments: list.map((item) => ({
				id: `i${item.number}`,
				number: item.number,
				plannedAmount: item.planned,
				paymentAmounts: item.paid ?? [],
			})),
		})

	it("divide o saldo entre as parcelas em aberto, com o resto na ultima", () => {
		const result = replan(1000, [
			{ number: 1, planned: 0, paid: [301] },
			{ number: 2, planned: 350 },
			{ number: 3, planned: 349 },
		])
		expect(result.outstanding).toBe(699)
		expect(result.status).toBe("ACTIVE")
		expect(result.installments.map((i) => i.plannedAfter)).toEqual([0, 349, 350])
		expect(result.needsNewInstallments).toBe(false)
	})

	it("mantem o valor das parcelas atrasadas anteriores a ultima paga", () => {
		const result = replan(1000, [
			{ number: 1, planned: 200 },
			{ number: 2, planned: 400, paid: [400] },
			{ number: 3, planned: 400 },
		])
		expect(result.installments.map((i) => i.plannedAfter)).toEqual([200, 0, 400])
		expect(result.outstanding).toBe(600)
	})

	it("quita a divida e zera as parcelas quando o saldo acaba", () => {
		const result = replan(500, [
			{ number: 1, planned: 0, paid: [200] },
			{ number: 2, planned: 300, paid: [300] },
		])
		expect(result.status).toBe("PAID")
		expect(result.outstanding).toBe(0)
		expect(result.installments.every((i) => i.plannedAfter === 0)).toBe(true)
	})

	it("sinaliza quando sobra saldo sem parcelas pendentes", () => {
		const result = replan(1000, [{ number: 1, planned: 0, paid: [400] }])
		expect(result.outstanding).toBe(600)
		expect(result.needsNewInstallments).toBe(true)
	})
})

describe("planDebtPaymentChange", () => {
	const base = {
		totalAmount: 1000,
		installments: [
			installment(1, 0, [{ id: "p1", amount: 300 }]),
			installment(2, 350),
			installment(3, 350),
		],
	}

	it("corrigir para mais reduz o saldo e as parcelas futuras", () => {
		const result = planDebtPaymentChange({
			...base,
			change: { type: "UPDATE", paymentId: "p1", amount: 400 },
		})
		expect(result).toMatchObject({ ok: true, outstanding: 600, status: "ACTIVE" })
		if (result.ok)
			expect(result.installments.map((i) => i.plannedAfter)).toEqual([0, 300, 300])
	})

	it("corrigir para menos devolve saldo as parcelas futuras", () => {
		const result = planDebtPaymentChange({
			...base,
			change: { type: "UPDATE", paymentId: "p1", amount: 100 },
		})
		if (!result.ok) throw new Error(result.error)
		expect(result.outstanding).toBe(900)
		expect(result.installments.map((i) => i.plannedAfter)).toEqual([0, 450, 450])
	})

	it("quitar com a correcao marca a divida como paga", () => {
		const result = planDebtPaymentChange({
			...base,
			change: { type: "UPDATE", paymentId: "p1", amount: 1000 },
		})
		expect(result).toMatchObject({ ok: true, status: "PAID", outstanding: 0 })
	})

	it("recusa valor acima do saldo, zero e pagamento inexistente", () => {
		expect(
			planDebtPaymentChange({
				...base,
				change: { type: "UPDATE", paymentId: "p1", amount: 1001 },
			}),
		).toEqual({
			ok: false,
			error: "O pagamento não pode superar o saldo da dívida",
		})
		expect(
			planDebtPaymentChange({
				...base,
				change: { type: "UPDATE", paymentId: "p1", amount: 0 },
			}),
		).toMatchObject({ ok: false })
		expect(
			planDebtPaymentChange({
				...base,
				change: { type: "DELETE", paymentId: "nope" },
			}),
		).toEqual({ ok: false, error: "Pagamento não encontrado" })
	})

	it("reabre uma divida quitada ao corrigir o pagamento para menos", () => {
		const result = planDebtPaymentChange({
			totalAmount: 500,
			installments: [installment(1, 0, [{ id: "p1", amount: 500 }])],
			change: { type: "UPDATE", paymentId: "p1", amount: 200 },
		})
		expect(result).toMatchObject({
			ok: true,
			status: "ACTIVE",
			outstanding: 300,
			needsNewInstallments: true,
		})
	})
})

describe("planDebtTotalChange", () => {
	const base = {
		totalAmount: 1000,
		installments: [
			installment(1, 0, [{ id: "p1", amount: 300 }]),
			installment(2, 350),
			installment(3, 350),
		],
	}

	it("redistribui o novo saldo entre as parcelas em aberto", () => {
		const result = planDebtTotalChange({ ...base, newTotalAmount: 1500 })
		if (!result.ok) throw new Error(result.error)
		expect(result.outstanding).toBe(1200)
		expect(result.installments.map((i) => i.plannedAfter)).toEqual([0, 600, 600])
	})

	it("nao aceita total menor que o ja pago nem zero", () => {
		expect(planDebtTotalChange({ ...base, newTotalAmount: 299 })).toEqual({
			ok: false,
			error: "O valor total não pode ser menor que o já pago",
		})
		expect(planDebtTotalChange({ ...base, newTotalAmount: 0 })).toMatchObject({
			ok: false,
		})
	})

	it("quita a divida quando o novo total iguala o pago", () => {
		const result = planDebtTotalChange({ ...base, newTotalAmount: 300 })
		expect(result).toMatchObject({ ok: true, status: "PAID", outstanding: 0 })
	})
})
