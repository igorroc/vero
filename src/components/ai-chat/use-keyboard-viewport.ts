"use client"

import { useEffect, useState, type RefObject } from "react"

/** Diferença mínima de altura para considerar que o teclado está aberto. */
const MIN_KEYBOARD_HEIGHT = 150

/**
 * No celular o teclado cobre a página sem redimensioná-la, e o navegador rola
 * tudo para cima. Enquanto ele estiver aberto com o foco dentro de `ref`,
 * retorna a área ainda visível da tela; nos demais casos, null.
 */
export function useKeyboardViewport(ref: RefObject<HTMLElement | null>) {
	const [box, setBox] = useState<{ top: number; height: number } | null>(null)

	useEffect(() => {
		const viewport = window.visualViewport
		if (!viewport) return

		const update = () => {
			const isPhone = window.matchMedia(
				"(max-width: 767px) and (pointer: coarse)",
			).matches
			// A escala desconta o zoom por pinça, que também encolhe a área visível.
			const covered = window.innerHeight - viewport.height * viewport.scale
			const focused = ref.current?.contains(document.activeElement) ?? false
			setBox(
				isPhone && focused && covered > MIN_KEYBOARD_HEIGHT
					? { top: viewport.offsetTop, height: viewport.height }
					: null,
			)
		}

		viewport.addEventListener("resize", update)
		viewport.addEventListener("scroll", update)
		return () => {
			viewport.removeEventListener("resize", update)
			viewport.removeEventListener("scroll", update)
		}
	}, [ref])

	return box
}
