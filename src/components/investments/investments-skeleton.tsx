import { Skeleton } from "@nextui-org/react"

export function InvestmentsListSkeleton() {
	return (
		<div
			className="space-y-6"
			role="status"
			aria-busy="true"
			aria-label="Carregando planos de investimento"
		>
			<div className="grid grid-cols-1 gap-4 md:grid-cols-2">
				<Skeleton className="h-32 rounded-2xl" />
				<Skeleton className="h-32 rounded-2xl" />
			</div>
			<div className="flex items-center justify-between">
				<Skeleton className="h-6 w-40 rounded-lg" />
				<Skeleton className="h-10 w-32 rounded-xl" />
			</div>
			<div className="space-y-4">
				{Array.from({ length: 2 }, (_, index) => (
					<div
						key={index}
						className="modern-card flex items-center justify-between gap-3 p-4"
					>
						<div className="space-y-2">
							<Skeleton className="h-5 w-40 rounded-lg" />
							<Skeleton className="h-4 w-56 rounded-lg" />
						</div>
						<Skeleton className="h-8 w-28 rounded-lg" />
					</div>
				))}
			</div>
		</div>
	)
}
