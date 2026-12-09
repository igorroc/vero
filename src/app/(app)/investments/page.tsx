import type { Metadata } from "next"
import { InvestmentsList } from "@/components/investments"
import { PageHeader } from "@/components/ui"

export const metadata: Metadata = {
	title: "Investimentos | Vero",
}

export default function InvestmentsPage() {
	return (
		<>
			<PageHeader
				title="Investimentos"
				subtitle="Acompanhe seus planos de investimento e metas"
			/>
			<InvestmentsList />
		</>
	)
}
