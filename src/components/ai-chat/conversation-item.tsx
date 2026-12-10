"use client"

import { useState } from "react"
import {
	Dropdown,
	DropdownItem,
	DropdownMenu,
	DropdownTrigger,
} from "@nextui-org/react"
import { MessageCircle, MoreHorizontal, Pencil, Trash2 } from "lucide-react"

/**
 * Linha da lista de conversas. O horário dá lugar ao menu "..." quando o mouse
 * passa por cima; em telas de toque os dois ficam visíveis.
 */
export function ConversationItem({
	title,
	preview,
	time,
	isActive,
	onOpen,
	onRename,
	onDelete,
}: {
	title: string
	preview: string
	time: string
	isActive: boolean
	onOpen: () => void
	onRename: () => void
	onDelete: () => void
}) {
	const [menuOpen, setMenuOpen] = useState(false)
	const [confirming, setConfirming] = useState(false)

	return (
		<div
			className={`group/item relative w-full rounded-xl transition-colors ${
				isActive
					? "bg-teal-50 dark:bg-teal-950"
					: "hover:bg-slate-50 dark:hover:bg-slate-800/60"
			}`}
		>
			<button
				type="button"
				onClick={onOpen}
				className="flex w-full items-start gap-2.5 rounded-xl px-2 py-2.5 text-left"
			>
				<MessageCircle
					size={18}
					className="mt-0.5 shrink-0 text-slate-500 dark:text-slate-400"
				/>
				<span className="min-w-0 flex-1">
					<span className="flex items-center gap-2">
						<span className="min-w-0 flex-1 truncate text-sm font-bold text-slate-800 dark:text-slate-100">
							{title}
						</span>
						<span
							className={`shrink-0 text-[11px] text-slate-400 group-focus-within/item:invisible group-hover/item:invisible [@media(hover:none)]:!visible [@media(hover:none)]:mr-8 ${
								menuOpen ? "invisible" : ""
							}`}
						>
							{time}
						</span>
					</span>
					<span className="block truncate text-xs text-slate-500">
						{preview}
					</span>
				</span>
			</button>
			<div className="absolute right-1 top-1.5">
				<Dropdown
					placement="bottom-end"
					isOpen={menuOpen}
					onOpenChange={(open) => {
						setMenuOpen(open)
						if (!open) setConfirming(false)
					}}
				>
					<DropdownTrigger>
						<button
							type="button"
							aria-label={`Opções da conversa ${title}`}
							className={`flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200 focus:opacity-100 group-focus-within/item:opacity-100 group-hover/item:opacity-100 dark:hover:bg-slate-700 [@media(hover:none)]:opacity-100 ${
								menuOpen ? "opacity-100" : "opacity-0"
							}`}
						>
							<MoreHorizontal size={16} />
						</button>
					</DropdownTrigger>
					{/* Sem DropdownSection: com ela a NextUI ignora o closeOnSelect do item. */}
					<DropdownMenu aria-label={`Ações da conversa ${title}`}>
						<DropdownItem
							key="rename"
							showDivider
							startContent={<Pencil size={14} />}
							onPress={onRename}
						>
							Editar
						</DropdownItem>
						<DropdownItem
							key="delete"
							color="danger"
							className="text-danger data-[hover=true]:!text-white"
							startContent={<Trash2 size={14} />}
							// O primeiro toque pede confirmação com o menu ainda aberto.
							closeOnSelect={confirming}
							onPress={() => (confirming ? onDelete() : setConfirming(true))}
						>
							{confirming ? "Confirmar exclusão" : "Excluir"}
						</DropdownItem>
					</DropdownMenu>
				</Dropdown>
			</div>
		</div>
	)
}
