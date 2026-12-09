"use client"

import { useState } from "react"
import { Sidebar } from "./sidebar"
import { Header } from "./header"
import type { AccountWithBalance } from "@/features/accounts"
import { useAccountBalances } from "@/lib/queries"
import { BottomNav } from "./bottom-nav"
import { SessionView } from "@/lib/session-view-types"

interface AppLayoutProps {
	children: React.ReactNode
	userName?: string
	userEmail?: string
	accounts: AccountWithBalance[]
	isSuperAdmin: boolean
	sessionView: SessionView
}

export function AppLayout({
	children,
	userName,
	userEmail,
	accounts: initialAccounts,
	isSuperAdmin,
	sessionView,
}: AppLayoutProps) {
	// Os saldos do cabeçalho acompanham o cache: mutações os invalidam.
	const accounts = useAccountBalances(initialAccounts).data ?? initialAccounts
	const [sidebarCollapsed, setSidebarCollapsed] = useState(false)

	return (
		<div className="min-h-screen bg-background text-foreground">
			{/* Sidebar - only visible on desktop */}
			<Sidebar
				collapsed={sidebarCollapsed}
				onCollapsedChange={setSidebarCollapsed}
				isAdminView={sessionView === SessionView.ADMIN}
			/>

			{/* Main content area */}
			<div
				className={`transition-all duration-300 ${
					sidebarCollapsed ? "md:ml-20" : "md:ml-64"
				}`}
			>
				{/* Header */}
				<Header
					userName={userName}
					userEmail={userEmail}
					accounts={accounts}
					isSuperAdmin={isSuperAdmin}
					sessionView={sessionView}
				/>

				{/* Page content - extra bottom padding on mobile for bottom nav */}
				<main className="p-4 pb-24 sm:p-6 md:pb-6">
					<div className="mx-auto w-full max-w-5xl">{children}</div>
				</main>
			</div>

			{/* Bottom navigation - only visible on mobile */}
			<BottomNav isAdminView={sessionView === SessionView.ADMIN} />
		</div>
	)
}
