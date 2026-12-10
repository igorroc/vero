import { convertToModelMessages, stepCountIs, streamText } from "ai"

import { getUserBySession } from "@/lib/auth"
import {
	AiNotConfiguredError,
	getReasoningProviderOptions,
	getStatementModel,
} from "@/lib/ai/client"
import { buildSystemPrompt } from "@/features/ai-chat/prompts"
import { chatTools } from "@/features/ai-chat/tools"
import { chatWriteTools } from "@/features/ai-chat/write-tools"
import {
	ensureConversationTitle,
	getHistoryForModel,
	saveChatMessage,
} from "@/features/ai-chat/conversations"
import {
	detectPromptInjection,
	REFUSAL_INJECTION,
	refusalStreamResponse,
} from "@/features/ai-chat/guardrails"
import { AI_HISTORY_LIMIT, extractLastUserText } from "@/features/ai-chat/history"
import { sanitizeAssistantReply } from "@/features/ai-chat/text"

export const maxDuration = 60

export async function POST(req: Request) {
	const user = await getUserBySession()
	if (!user) {
		return Response.json({ error: "Não autenticado" }, { status: 401 })
	}

	const { messages, conversationId } = await req.json()
	const incoming = Array.isArray(messages) ? messages : []
	const userText = extractLastUserText(incoming)

	// Persistência é best-effort: sem conversationId (modo sessão) ou com
	// banco ainda não migrado, o chat segue normalmente sem histórico.
	const persistId =
		typeof conversationId === "string" && conversationId.trim()
			? conversationId.trim()
			: null

	// Guardrail determinístico ANTES do modelo: injection explícita recebe
	// recusa enlatada, sem custo de IA e sem chance de obediência. O turno
	// é persistido para manter a coerência do histórico.
	if (detectPromptInjection(userText).blocked) {
		if (persistId) {
			await saveChatMessage(user.id, persistId, "USER", userText)
			await saveChatMessage(user.id, persistId, "ASSISTANT", REFUSAL_INJECTION)
			await ensureConversationTitle(user.id, persistId)
		}
		return refusalStreamResponse(REFUSAL_INJECTION)
	}

	let model
	try {
		model = getStatementModel()
	} catch (error) {
		if (error instanceof AiNotConfiguredError) {
			return Response.json({ error: error.message }, { status: 503 })
		}
		throw error
	}
	let contextMessages
	if (persistId) {
		const history = await getHistoryForModel(user.id, persistId)
		if (userText) {
			await saveChatMessage(user.id, persistId, "USER", userText)
		}
		contextMessages = [
			...history,
			...(userText ? [{ role: "user" as const, content: userText }] : []),
		]
	} else {
		const windowed = incoming.slice(-(AI_HISTORY_LIMIT * 2 + 1))
		contextMessages = await convertToModelMessages(windowed)
	}

	const result = streamText({
		model,
		system: buildSystemPrompt(),
		messages: contextMessages,
		tools: { ...chatTools, ...chatWriteTools },
		providerOptions: getReasoningProviderOptions(),
		// Default do SDK é 1 passo: a tool seria chamada e o resultado nunca
		// viraria resposta. Permite consultar e depois responder.
		stopWhen: stepCountIs(6),
		onFinish: async ({ text }) => {
			if (!persistId) return
			const clean = sanitizeAssistantReply(text ?? "")
			if (!clean) return
			await saveChatMessage(user.id, persistId, "ASSISTANT", clean)
			await ensureConversationTitle(user.id, persistId)
		},
	})
	return result.toUIMessageStreamResponse({ sendReasoning: true })
}
