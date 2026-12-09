import { Skeleton } from "@nextui-org/react"

export function EventsListSkeleton() {
	return (
		<div
			className="space-y-4 sm:space-y-6"
			role="status"
			aria-busy="true"
			aria-label="Carregando lançamentos"
		>
			{/* Resumo do orçamento */}
			<div className="modern-card space-y-4 rounded-2xl p-4 sm:rounded-3xl sm:p-6">
				<div className="flex items-center justify-between gap-4">
					<div className="space-y-2">
						<Skeleton className="h-4 w-32 rounded-lg" />
						<Skeleton className="h-8 w-40 rounded-lg" />
					</div>
					<Skeleton className="hidden h-10 w-24 rounded-lg sm:block" />
				</div>
				<Skeleton className="h-2 w-full rounded-full" />
			</div>
			{/* Filtros e ação */}
			<div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
				<Skeleton className="h-10 w-full rounded-xl sm:hidden" />
				<div className="hidden gap-2 sm:flex">
					{Array.from({ length: 3 }, (_, index) => (
						<Skeleton key={index} className="h-8 w-24 rounded-full" />
					))}
				</div>
				<Skeleton className="hidden h-10 w-40 rounded-full sm:block" />
			</div>
			<div className="flex items-center justify-between">
				<Skeleton className="h-6 w-36 rounded-lg" />
				<Skeleton className="h-4 w-16 rounded-lg" />
			</div>
			{/* Lista */}
			<div className="space-y-2">
				{Array.from({ length: 6 }, (_, index) => (
					<div
						key={index}
						className="modern-card flex items-center gap-3 p-3 sm:p-4"
					>
						<Skeleton className="h-10 w-10 shrink-0 rounded-full" />
						<div className="flex-1 space-y-2">
							<Skeleton className="h-4 w-1/2 rounded-lg" />
							<Skeleton className="h-3 w-1/3 rounded-lg" />
						</div>
						<Skeleton className="h-5 w-20 rounded-lg" />
					</div>
				))}
			</div>
		</div>
	)
}
