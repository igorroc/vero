import { Skeleton } from "@nextui-org/react"

function CardSkeleton({ children }: { children: React.ReactNode }) {
	return <div className="modern-card space-y-3 p-4 sm:p-6">{children}</div>
}

export function DashboardSkeleton() {
	return (
		<div
			className="mx-auto max-w-4xl space-y-4 sm:space-y-6"
			role="status"
			aria-busy="true"
			aria-label="Carregando dashboard"
		>
			{/* Limite diário */}
			<CardSkeleton>
				<Skeleton className="h-4 w-32 rounded-lg" />
				<Skeleton className="h-9 w-48 rounded-lg" />
				<Skeleton className="h-2 w-full rounded-full" />
			</CardSkeleton>
			{/* Saldo disponível */}
			<CardSkeleton>
				<Skeleton className="h-4 w-36 rounded-lg" />
				<Skeleton className="h-8 w-44 rounded-lg" />
			</CardSkeleton>
			{/* Gráfico de saldo */}
			<CardSkeleton>
				<Skeleton className="h-5 w-40 rounded-lg" />
				<Skeleton className="h-48 w-full rounded-xl sm:h-64" />
			</CardSkeleton>
			{/* Saldo no fim do mês */}
			<CardSkeleton>
				<Skeleton className="h-4 w-44 rounded-lg" />
				<div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
					{Array.from({ length: 3 }, (_, index) => (
						<Skeleton key={index} className="h-16 rounded-xl" />
					))}
				</div>
			</CardSkeleton>
			{/* Orçamento e comparação */}
			<CardSkeleton>
				<Skeleton className="h-5 w-36 rounded-lg" />
				<Skeleton className="h-2 w-full rounded-full" />
				<Skeleton className="h-4 w-2/3 rounded-lg" />
			</CardSkeleton>
			{/* Próximos eventos */}
			<CardSkeleton>
				<Skeleton className="h-5 w-40 rounded-lg" />
				{Array.from({ length: 3 }, (_, index) => (
					<div key={index} className="flex items-center gap-3">
						<Skeleton className="h-10 w-10 shrink-0 rounded-full" />
						<div className="flex-1 space-y-2">
							<Skeleton className="h-4 w-1/2 rounded-lg" />
							<Skeleton className="h-3 w-1/4 rounded-lg" />
						</div>
						<Skeleton className="h-4 w-16 rounded-lg" />
					</div>
				))}
			</CardSkeleton>
		</div>
	)
}
