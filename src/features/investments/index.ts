export {
	getInvestmentPlans,
	createInvestmentPlan,
	updateInvestmentPlan,
	deleteInvestmentPlan,
	getTotalMonthlyInvestment,
	type CreateInvestmentPlanInput,
	type UpdateInvestmentPlanInput,
	type InvestmentPlanWithDetails,
} from "./investment-plans"
export {
	registerInvestmentContribution,
	deleteInvestmentMovement,
	type RegisterInvestmentContributionInput,
} from "./investment-movements"

export { getMonthlyInvestmentAmount } from "./utils"
