"use client"

import { useEffect, useRef, useState } from "react"
import { useChat } from "@ai-sdk/react"
import { DefaultChatTransport } from "ai"
import { Button, Card, CardBody } from "@nextui-org/react"
import {
	BarChart3,
	Check,
	Loader2,
	Minus,
	PiggyBank,
	Send,
	ShieldCheck,
	UtensilsCrossed,
	X,
} from "lucide-react"
import { sanitizeAssistantReply } from "@/features/ai-chat/text"
import {
	createConversation,
	type PersistedChatMessage,
} from "@/features/ai-chat/conversations"
import { MarkdownText } from "./markdown-text"
import { Reasoning } from "./reasoning"
import {
	deriveIntermediateSteps,
	deriveThoughtSteps,
	reasoningTextOf,
	splitMessageSteps,
	ThoughtBlock,
} from "./thought-steps"
import { useKeyboardViewport } from "./use-keyboard-viewport"

const SUGGESTIONS = [
	{ label: "Quanto posso gastar?", icon: UtensilsCrossed },
	{ label: "Faça um raio-x financeiro", icon: PiggyBank },
	{ label: "Últimos lançamentos", icon: BarChart3 },
]

const MAX_INPUT_HEIGHT = 120

function sentTimeKey(id: string): string {
	return `sent-${id}`
}

export function ChatPanel({
	userName,
	onClose,
	variant = "floating",
	conversationId,
	initialMessages = [],
	onConversationCreated,
	onThreadActivity,
}: {
	userName: string
	onClose?: () => void
	/** "page" remove os botões flutuantes e ocupa a altura disponível. */
	variant?: "floating" | "page"
	/**
	 * Persistência (fase 03.1). `undefined` = modo sessão legado (widget
	 * flutuante, sem banco). `null` = nova conversa (criada no 1º envio).
	 * string = conversa existente.
	 */
	conversationId?: string | null
	/** Histórico real já persistido (render estático acima das vivas). */
	initialMessages?: PersistedChatMessage[]
	/** Chamado com o id recém-criado (para o pai atualizar a lista). */
	onConversationCreated?: (id: string) => void
	/** Chamado quando uma troca termina (pai recarrega lista/título). */
	onThreadActivity?: () => void
}) {
	const { messages, sendMessage, status, error } = useChat({
		transport: new DefaultChatTransport({ api: "/api/ai/chat" }),
	})
	const [input, setInput] = useState("")
	const [collapsed, setCollapsed] = useState(false)
	const [createdId, setCreatedId] = useState<string | null>(null)
	const [turnDuration, setTurnDuration] = useState<number | undefined>(undefined)
	const persistent = conversationId !== undefined
	const effectiveId = conversationId ?? createdId
	// Timestamps sem estado: a chegada de mensagens já re-renderiza, então um
	// ref basta — e nenhum setState em effect pode entrar em loop.
	const sentAtRef = useRef<Record<string, string>>({})
	const bottomRef = useRef<HTMLDivElement>(null)
	const textareaRef = useRef<HTMLTextAreaElement>(null)
	const panelRef = useRef<HTMLDivElement>(null)
	const keyboard = useKeyboardViewport(panelRef)
	const busy = status === "streaming" || status === "submitted"

	// Rola só a lista de mensagens: scrollIntoView também arrastaria a página.
	useEffect(() => {
		const list = bottomRef.current?.parentElement
		list?.scrollTo({ top: list.scrollHeight, behavior: "smooth" })
	}, [messages, busy, keyboard?.height])

	useEffect(() => {
		const el = textareaRef.current
		if (!el) return
		el.style.height = "auto"
		el.style.height = `${Math.min(el.scrollHeight, MAX_INPUT_HEIGHT)}px`
	}, [input])

	// Avisa o pai quando uma troca termina (lista recarrega título/horário) e
	// mede a duração do turno para o rótulo "Pensou por Ns". Só dispara na
	// transição ocupado -> livre, nunca na montagem.
	const wasBusyRef = useRef(false)
	const turnStartRef = useRef<number | null>(null)
	useEffect(() => {
		if (busy) {
			if (turnStartRef.current === null) turnStartRef.current = Date.now()
			setTurnDuration(undefined)
		} else if (wasBusyRef.current) {
			onThreadActivity?.()
			if (turnStartRef.current !== null) {
				setTurnDuration(
					Math.round((Date.now() - turnStartRef.current) / 1000),
				)
				turnStartRef.current = null
			}
		}
		wasBusyRef.current = busy
	}, [busy, onThreadActivity])

	function sentTime(id: string): string {
		const key = sentTimeKey(id)
		let value = sentAtRef.current[key]
		if (!value) {
			value = new Date().toLocaleTimeString("pt-BR", {
				hour: "2-digit",
				minute: "2-digit",
			})
			sentAtRef.current[key] = value
		}
		return value
	}

	async function send(text: string) {
		const value = text.trim()
		if (!value || busy) return
		let threadId = effectiveId
		if (persistent && !threadId) {
			// Nova conversa: cria antes do 1º envio; se o banco ainda não
			// foi migrado, segue em modo sessão (sem persistir).
			const created = await createConversation()
			if (created.success) {
				threadId = created.id
				setCreatedId(created.id)
				onConversationCreated?.(created.id)
			}
		}
		void sendMessage(
			{ text: value },
			threadId ? { body: { conversationId: threadId } } : undefined,
		)
		setInput("")
	}

	const firstName = userName.trim().split(" ")[0] || "você"
	// O Gemini pode demorar vários segundos até o primeiro chunk do stream
	// (status "submitted" sem mensagem da assistente ainda). Mostra uma bolha
	// provisória para o usuário ter feedback imediato após enviar.
	const awaitingFirstChunk =
		busy &&
		messages.length > 0 &&
		messages[messages.length - 1]?.role === "user"

	const isPage = variant === "page"

	return (
		<Card
			ref={panelRef}
			// Com o teclado aberto, o chat ocupa exatamente a área que sobrou.
			style={
				keyboard
					? {
							position: "fixed",
							top: keyboard.top,
							left: 0,
							width: "100%",
							maxWidth: "none",
							height: keyboard.height,
							maxHeight: "none",
							borderRadius: 0,
							zIndex: 100,
						}
					: undefined
			}
			className={
				isPage
					? "flex h-full min-h-0 w-full flex-col overflow-hidden shadow-sm"
					: "flex max-h-[70vh] h-[560px] w-[calc(100vw-2rem)] max-w-md flex-col overflow-hidden shadow-2xl"
			}
		>
			<div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-700">
				<span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-300">
					<span className="text-lg font-black">V</span>
				</span>
				<div className="min-w-0 flex-1">
					<div className="flex items-center gap-2">
						<p className="truncate text-base font-bold text-slate-900 dark:text-white">
							Pergunte à Vero
						</p>
					</div>
					<p className="text-[11px] text-slate-400">Gerado pela IA</p>
				</div>
				{!isPage && (
					<Button
						size="sm"
						variant="light"
						isIconOnly
						aria-label="Minimizar"
						onPress={() => setCollapsed(!collapsed)}
					>
						<Minus size={16} />
					</Button>
				)}
				{onClose && (
					<Button
						size="sm"
						variant="light"
						isIconOnly
						aria-label="Fechar chat"
						onPress={onClose}
					>
						<X size={16} />
					</Button>
				)}
			</div>

			{!collapsed && (
				<>
					<CardBody className="flex flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-3 sm:px-4">
						{messages.length === 0 && initialMessages.length === 0 && (
							<>
								<div className="rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/60">
									<p className="text-[15px] font-semibold leading-snug text-slate-800 dark:text-slate-100">
										Olá, {firstName}. Posso te ajudar a entender seus gastos e
										planejar seus próximos passos.
									</p>
									<div className="mt-3 grid grid-cols-3 gap-2">
										{SUGGESTIONS.map(({ label, icon: Icon }) => (
											<button
												key={label}
												type="button"
												onClick={() => send(label)}
												className="flex flex-col items-start gap-1.5 rounded-xl border border-slate-200 bg-white p-2.5 text-left text-xs font-medium text-slate-700 hover:border-teal-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
											>
												<Icon
													size={16}
													className="text-teal-700 dark:text-teal-300"
												/>
												{label}
											</button>
										))}
									</div>
								</div>
							</>
						)}

						{/* Histórico real já persistido (leitura; o contexto da IA
						    vem do servidor pela conversa). */}
						{initialMessages.map((history, i) =>
							history.role === "user" ? (
								<div key={`history-${i}`} className="flex justify-end">
									<div className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-teal-700 px-3.5 py-2.5 text-sm text-white">
										{history.text}
									</div>
								</div>
							) : (
								<div key={`history-${i}`} className="flex gap-2">
									<span className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-teal-50 text-sm font-black text-teal-700 dark:bg-teal-950 dark:text-teal-300">
										V
									</span>
									<div className="min-w-0 flex-1 rounded-2xl rounded-tl-md border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
										<MarkdownText text={history.text} />
									</div>
								</div>
							),
						)}

						{messages.map((message) => {
							if (message.role === "user") {
								const text = message.parts
									.filter(
										(part): part is { type: "text"; text: string } =>
											"text" in part && typeof part.text === "string",
									)
									.map((part) => part.text)
									.join("")
								return (
									<div key={message.id} className="flex justify-end">
										<div className="max-w-[85%]">
											<div className="whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-teal-700 px-3.5 py-2.5 text-sm text-white">
												{text}
											</div>
											<p className="mt-0.5 flex items-center justify-end gap-1 text-[11px] text-slate-400">
												{sentTime(message.id)}
												<Check size={12} strokeWidth={3} />
											</p>
										</div>
									</div>
								)
							}

							const looseParts = message.parts.map((part) => ({
								type: part.type,
								state: "state" in part ? String(part.state ?? "") : "",
								toolName:
									"toolName" in part && typeof part.toolName === "string"
										? part.toolName
										: undefined,
								input: "input" in part ? part.input : undefined,
								text:
									"text" in part && typeof part.text === "string"
										? part.text
										: undefined,
							}))
							const split = splitMessageSteps(looseParts)
							const finalStep = split[split.length - 1] ?? []
							// Etapas: tools dos steps intermediários e do step final.
							// O texto final aparece abaixo; raciocínio nativo, à parte.
							const steps = [
								...deriveIntermediateSteps(split),
								...deriveThoughtSteps(finalStep),
							]
							const reasoningText = reasoningTextOf(looseParts)
							const lastPartType = looseParts[looseParts.length - 1]?.type
							const textBuckets: string[][] = [[]]
							message.parts.forEach((part) => {
								if (part.type === "step-start") {
									textBuckets.push([])
									return
								}
								if ("text" in part && typeof part.text === "string") {
									textBuckets[textBuckets.length - 1].push(part.text)
								}
							})
					const texts = (textBuckets[textBuckets.length - 1] ?? [])
						.map((text) => sanitizeAssistantReply(text))
						.filter(Boolean)
							const isLastMessage =
								messages[messages.length - 1]?.id === message.id
							const isStreaming = busy && isLastMessage

							return (
								<div key={message.id} className="flex gap-2">
									<span className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-teal-50 text-sm font-black text-teal-700 dark:bg-teal-950 dark:text-teal-300">
										V
									</span>
									<div className="flex min-w-0 flex-1 flex-col gap-2 rounded-2xl rounded-tl-md border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
										{reasoningText.trim().length > 0 && (
											<Reasoning
												text={reasoningText}
												isStreaming={isStreaming && lastPartType === "reasoning"}
												duration={isLastMessage ? turnDuration : undefined}
											/>
										)}
										{steps.length > 0 && (
											<ThoughtBlock
												steps={steps}
												duration={
													isLastMessage && reasoningText.trim().length === 0
														? turnDuration
														: undefined
												}
											/>
										)}
									{texts.map((text, i) => (
										<MarkdownText key={i} text={text} />
									))}
									{!isStreaming && texts.length === 0 && (
										<p className="text-xs text-slate-500">
											Não consegui formular a resposta. Tente reformular a
											pergunta.
										</p>
									)}
										{isStreaming && texts.length === 0 && (
											<p className="text-xs text-slate-400">
												Vero está escrevendo…
											</p>
										)}
										<p className="text-right text-[11px] text-slate-400">
											{sentTime(message.id)}
										</p>
									</div>
								</div>
							)
						})}

						{awaitingFirstChunk && (
							<div className="flex gap-2" aria-live="polite">
								<span className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-teal-50 text-sm font-black text-teal-700 dark:bg-teal-950 dark:text-teal-300">
									V
								</span>
								<div className="flex min-w-0 flex-1 items-center gap-2 rounded-2xl rounded-tl-md border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
									<Loader2
										size={15}
										className="animate-spin text-teal-700 dark:text-teal-300"
									/>
									<p className="text-xs text-slate-500">
										Vero está pensando…
									</p>
								</div>
							</div>
						)}

						{error && (
							<p className="text-xs text-red-500">
								Não foi possível responder. Tente de novo.
							</p>
						)}
						<div ref={bottomRef} />
					</CardBody>

					<div className="border-t border-slate-200 px-3 pb-2 pt-2.5 dark:border-slate-700 sm:px-4">
						<div className="flex items-end gap-2 rounded-3xl border border-slate-200 py-1.5 pl-4 pr-1.5 transition-colors focus-within:border-teal-600 dark:border-slate-700 dark:focus-within:border-teal-500">
							<textarea
								ref={textareaRef}
								rows={1}
								aria-label="Mensagem"
								placeholder="Pergunte sobre suas finanças…"
								value={input}
								onChange={(event) => setInput(event.target.value)}
								onKeyDown={(event) => {
									// No teclado do celular não há Shift+Enter: o Enter
									// quebra a linha e o envio fica no botão.
									if (
										event.key === "Enter" &&
										!event.shiftKey &&
										!event.ctrlKey &&
										!event.metaKey &&
										!event.nativeEvent.isComposing &&
										!window.matchMedia("(pointer: coarse)").matches
									) {
										event.preventDefault()
										void send(input)
									}
								}}
								// 16px no celular: abaixo disso o iOS dá zoom ao focar.
								className="min-w-0 flex-1 resize-none self-center overflow-y-auto bg-transparent py-0 text-base leading-6 outline-none placeholder:text-slate-400 focus-visible:outline-none sm:text-sm sm:leading-5"
							/>
							<button
								type="button"
								aria-label={busy ? "Enviando" : "Enviar"}
								disabled={!input.trim() || busy}
								// Mantém o foco no campo para o teclado não fechar no toque.
								onPointerDown={(event) => event.preventDefault()}
								onClick={() => send(input)}
								className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-teal-700 text-white transition-opacity disabled:opacity-40"
							>
								{busy ? (
									<Loader2 size={16} className="animate-spin" />
								) : (
									<Send size={16} />
								)}
							</button>
						</div>
						{!keyboard && (
							<p className="mt-1.5 flex items-center justify-center gap-1 text-center text-[11px] text-slate-400">
								<ShieldCheck size={12} />
								Suas informações estão seguras e são usadas apenas para te
								ajudar.
							</p>
						)}
					</div>
				</>
			)}
		</Card>
	)
}
