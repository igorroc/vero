"use server"

import { Prisma } from "@prisma/client"
import prisma from "@/lib/db"
import { getUserBySession } from "@/lib/auth"
import { dollarsToCents, startOfDay } from "@/types/finance"
import {
	buildDebtInstallmentPlan,
	canRegisterDebtPayment,
	distributeRemainingDebt,
} from "@/lib/engines/debt"
import { canUse, checkLimit } from "@/features/billing"

export interface CreateDebtInput {
	creditor: string
	description: string
	categoryId: string
	totalAmount: number
}

export interface GenerateDebtInstallmentsInput {
	debtId: string
	installmentCount: number
	firstDueDate: Date
}

export interface RegisterDebtPaymentInput {
	installmentId: string
	accountId: string
	amount: number
	date: Date
	description?: string
}

const debtInclude = {
	category: { include: { categoryGroup: true } },
	installments: {
		orderBy: { number: "asc" },
		include: {
			payments: { include: { event: { include: { account: true } } } },
		},
	},
} satisfies Prisma.DebtInclude

export type DebtWithDetails = Prisma.DebtGetPayload<{
	include: typeof debtInclude
}>

function getOutstandingAmount(debt: DebtWithDetails) {
	return (
		debt.totalAmount -
		debt.installments
			.flatMap((installment) => installment.payments)
			.reduce((total, payment) => total + payment.amount, 0)
	)
}

export async function createDebt(input: CreateDebtInput) {
	try {
		const user = await getUserBySession()
		if (!user) return { success: false, error: "Não autenticado" } as const
		if (!(await canUse(user.id, "debts.manage"))) {
			return {
				success: false,
				error: "O plano atual não permite gerir dívidas.",
			} as const
		}
		const totalAmount = dollarsToCents(input.totalAmount)
		if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
			return {
				success: false,
				error: "Informe um valor total maior que zero",
			} as const
		}
		if (!input.creditor.trim() || !input.description.trim()) {
			return {
				success: false,
				error: "Credor e descrição são obrigatórios",
			} as const
		}
		const category = await prisma.category.findFirst({
			where: {
				id: input.categoryId,
				userId: user.id,
				categoryGroupId: "debts",
			},
			select: { id: true, categoryGroup: { select: { type: true } } },
		})
		if (!category || category.categoryGroup.type !== "ESSENTIAL") {
			return {
				success: false,
				error: "Selecione uma categoria do grupo Dívidas",
			} as const
		}
		const debt = await prisma.debt.create({
			data: {
				userId: user.id,
				categoryId: category.id,
				creditor: input.creditor.trim(),
				description: input.description.trim(),
				totalAmount,
			},
			include: debtInclude,
		})
		return { success: true, debt } as const
	} catch (error) {
		console.error("Failed to create debt:", error)
		return { success: false, error: "Não foi possível criar a dívida" } as const
	}
}

export async function generateDebtInstallments(
	input: GenerateDebtInstallmentsInput,
) {
	try {
		const user = await getUserBySession()
		if (!user) return { success: false, error: "Não autenticado" } as const
		if (!(await canUse(user.id, "debts.manage"))) {
			return {
				success: false,
				error: "O plano atual não permite gerir dívidas.",
			} as const
		}
		if (
			!Number.isInteger(input.installmentCount) ||
			input.installmentCount <= 0 ||
			input.installmentCount > 120
		) {
			return {
				success: false,
				error: "Informe entre 1 e 120 parcelas",
			} as const
		}
		const debt = await prisma.debt.findFirst({
			where: { id: input.debtId, userId: user.id, status: "ACTIVE" },
			include: {
				installments: {
					include: { payments: { select: { amount: true } } },
				},
			},
		})
		if (!debt)
			return { success: false, error: "Dívida não encontrada" } as const
		if (
			debt.installments.some((installment) => installment.plannedAmount > 0)
		) {
			return {
				success: false,
				error: "Esta dívida já possui parcelas pendentes",
			} as const
		}
		const paidAmount = debt.installments
			.flatMap((installment) => installment.payments)
			.reduce((total, payment) => total + payment.amount, 0)
		const outstandingAmount = debt.totalAmount - paidAmount
		if (outstandingAmount <= 0) {
			return { success: false, error: "Esta dívida já está quitada" } as const
		}
		const installments = buildDebtInstallmentPlan(
			outstandingAmount,
			input.installmentCount,
			startOfDay(input.firstDueDate),
		).map((installment) => ({
			...installment,
			number: debt.installmentCount + installment.number,
		}))
		await prisma.debtInstallment.createMany({
			data: installments.map((installment) => ({
				...installment,
				debtId: debt.id,
			})),
		})
		await prisma.debt.update({
			where: { id: debt.id },
			data: {
				installmentCount: debt.installmentCount + input.installmentCount,
			},
		})
		const budgetPeriods = Array.from(
			new Map(
				installments.map((installment) => {
					const year = installment.dueDate.getUTCFullYear()
					const month = installment.dueDate.getUTCMonth() + 1
					return [`${year}-${month}`, { userId: user.id, year, month }]
				}),
			).values(),
		)
		await prisma.budget.createMany({
			data: budgetPeriods,
			skipDuplicates: true,
		})
		return { success: true, generatedCount: installments.length } as const
	} catch (error) {
		console.error("Failed to generate debt installments:", error)
		return {
			success: false,
			error: "Não foi possível gerar as parcelas",
		} as const
	}
}

export async function getDebts() {
	try {
		const user = await getUserBySession()
		if (!user) return { success: false, error: "Não autenticado" } as const
		const debts = await prisma.debt.findMany({
			where: { userId: user.id },
			include: debtInclude,
			orderBy: [{ status: "asc" }, { createdAt: "desc" }],
		})
		return {
			success: true,
			debts: debts.map((debt) => ({
				...debt,
				outstandingAmount: getOutstandingAmount(debt),
			})),
		} as const
	} catch (error) {
		console.error("Failed to get debts:", error)
		return {
			success: false,
			error: "Não foi possível carregar as dívidas",
		} as const
	}
}

export async function getDebt(debtId: string) {
	try {
		const user = await getUserBySession()
		if (!user) return { success: false, error: "Não autenticado" } as const
		const debt = await prisma.debt.findFirst({
			where: { id: debtId, userId: user.id },
			include: debtInclude,
		})
		if (!debt)
			return { success: false, error: "Dívida não encontrada" } as const
		return {
			success: true,
			debt: { ...debt, outstandingAmount: getOutstandingAmount(debt) },
		} as const
	} catch (error) {
		console.error("Failed to get debt:", error)
		return {
			success: false,
			error: "Não foi possível carregar a dívida",
		} as const
	}
}

export async function registerDebtPayment(input: RegisterDebtPaymentInput) {
	try {
		const user = await getUserBySession()
		if (!user) return { success: false, error: "Não autenticado" } as const
		if (!(await canUse(user.id, "debt-payments.manage"))) {
			return {
				success: false,
				error: "O plano atual não permite registrar pagamentos de dívidas.",
			} as const
		}
		const amount = dollarsToCents(input.amount)
		if (!Number.isFinite(amount) || amount <= 0)
			return {
				success: false,
				error: "Informe um valor maior que zero",
			} as const
		const paymentDate = input.date
		if (Number.isNaN(paymentDate.getTime()))
			return {
				success: false,
				error: "Informe uma data de pagamento válida",
			} as const
		// A data vem como meia-noite local do usuário: só é futura se vier depois de agora.
		if (paymentDate.getTime() > Date.now())
			return {
				success: false,
				error: "O pagamento de dívida deve ter data de hoje ou anterior",
			} as const
		const installment = await prisma.debtInstallment.findFirst({
			where: {
				id: input.installmentId,
				debt: { userId: user.id, status: "ACTIVE" },
			},
			include: {
				payments: true,
				debt: {
					include: {
						installments: {
							include: { payments: true },
							orderBy: { number: "asc" },
						},
					},
				},
			},
		})
		if (!installment)
			return { success: false, error: "Parcela não encontrada" } as const
		if (!canRegisterDebtPayment(installment.payments.length))
			return {
				success: false,
				error: "Esta parcela já possui um pagamento registrado",
			} as const
		const account = await prisma.account.findFirst({
			where: { id: input.accountId, userId: user.id },
			select: { id: true },
		})
		if (!account)
			return { success: false, error: "Conta não encontrada" } as const
		const paidAmount = installment.debt.installments
			.flatMap((item) => item.payments)
			.reduce((total, payment) => total + payment.amount, 0)
		const outstandingAmount = installment.debt.totalAmount - paidAmount
		if (amount > outstandingAmount)
			return {
				success: false,
				error: "O pagamento não pode superar o saldo da dívida",
			} as const

		const result = await prisma.$transaction(
			async (tx) => {
				const eventLimit = await checkLimit(
					user.id,
					"events.create.monthly",
					1,
					tx,
				)
				if (!eventLimit.allowed) return null
				const event = await tx.event.create({
					data: {
						userId: user.id,
						accountId: account.id,
						categoryId: installment.debt.categoryId,
						description: `Pagamento ${installment.number}/${installment.debt.installmentCount} - ${installment.debt.creditor}`,
						amount: -amount,
						type: "EXPENSE",
						costType: "RECURRENT",
						status: "CONFIRMED",
						priority: "REQUIRED",
						date: paymentDate,
					},
				})
				await tx.debtPayment.create({
					data: { installmentId: installment.id, eventId: event.id, amount },
				})
				const remainingAmount = outstandingAmount - amount
				const currentPlannedAmount = Math.max(
					0,
					installment.plannedAmount - amount,
				)
				const futureInstallments = installment.debt.installments.filter(
					(item) => item.number > installment.number,
				)
				const distribution = distributeRemainingDebt(
					remainingAmount - currentPlannedAmount,
					futureInstallments,
				)
				await tx.debtInstallment.update({
					where: { id: installment.id },
					data: { plannedAmount: currentPlannedAmount },
				})
				await Promise.all(
					distribution.map((item) =>
						tx.debtInstallment.update({
							where: { id: item.id },
							data: { plannedAmount: item.plannedAmount },
						}),
					),
				)
				if (remainingAmount === 0)
					await tx.debt.update({
						where: { id: installment.debtId },
						data: { status: "PAID" },
					})
				return event
			},
			{ isolationLevel: "Serializable" },
		)
		if (!result)
			return {
				success: false,
				error: "Você atingiu o limite mensal de lançamentos do seu plano.",
			} as const
		return { success: true, event: result } as const
	} catch (error) {
		console.error("Failed to register debt payment:", error)
		return {
			success: false,
			error: "Não foi possível registrar o pagamento",
		} as const
	}
}
