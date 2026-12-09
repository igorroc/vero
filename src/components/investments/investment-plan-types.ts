import type { InvestmentPlanWithDetails } from "@/features/investments"

export type InvestmentPlanWithAccount = InvestmentPlanWithDetails
export type InvestmentPlanMovementView =
	InvestmentPlanWithDetails["movements"][number]
