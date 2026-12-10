import type { Metadata } from "next"
import { BudgetsContent } from "@/components/budgets"

export const metadata: Metadata = { title: "Orçamentos | Vero" }

export default function BudgetsPage() {
	return <BudgetsContent />
}
