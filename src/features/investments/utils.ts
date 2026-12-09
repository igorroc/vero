import type { InvestmentPlan } from "@prisma/client"
import { getMonthlyEquivalent } from "@/lib/engines/investment-plan"

/**
 * Calculate monthly investment amount (in cents) from a plan.
 * Uses exact ratios and rounds only the result (ADR-001).
 */
export function getMonthlyInvestmentAmount(
	plan: Pick<InvestmentPlan, "amount" | "frequency">,
): number {
	return getMonthlyEquivalent(plan.amount, plan.frequency)
}
