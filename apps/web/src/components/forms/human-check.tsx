'use client'
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import type { SiteLocale } from '@platform/contracts/content'

/** Lo que se usa de la API de Turnstile (https://developers.cloudflare.com/turnstile/). */
type Turnstile = {
  render(container: HTMLElement, options: Record<string, unknown>): string | undefined
  reset(id: string): void
  remove(id: string): void
}
declare global {
  interface Window {
    turnstile?: Turnstile
  }
}

export type HumanCheckHandle = {
  /** La prueba para el próximo envío; espera si aún se está obteniendo. Es de un solo uso. */
  token(): Promise<string>
  /** Pide otra: hace falta después de cada envío fallido. */
  renew(): void
}

const source = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
let loading: Promise<Turnstile> | undefined

/** Carga el guion una sola vez y solo cuando un formulario lo necesita. */
const load = () =>
  (loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement('script')
    const fail = () => {
      loading = undefined
      script.remove()
      reject(new Error('turnstile'))
    }
    script.src = source
    script.async = true
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : fail())
    script.onerror = fail
    document.head.append(script)
  }))

/** Lo que se espera por la prueba antes de dar el envío por fallido. */
const patience = 30_000

/**
 * Comprobación contra robots (Cloudflare Turnstile). Casi nadie la ve: solo aparece si Cloudflare
 * necesita que la persona marque una casilla. La API confirma la prueba antes de registrar nada.
 */
export function HumanCheck({
  siteKey,
  action,
  locale,
  ref,
}: {
  siteKey: string
  action: 'inquiry' | 'claim'
  locale: SiteLocale
  ref: Ref<HumanCheckHandle>
}) {
  // Cloudflare pide marcar la casilla: hasta entonces no ocupa sitio en el formulario.
  const [asking, setAsking] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const widget = useRef<{ api: Turnstile; id: string } | null>(null)
  const proof = useRef('')
  const failed = useRef(false)
  const waiting = useRef<{ resolve(token: string): void; reject(error: Error): void } | null>(null)
  const start = useRef<() => void>(() => {})

  useImperativeHandle(ref, () => ({
    token: () =>
      new Promise<string>((resolve, reject) => {
        if (proof.current) return resolve(proof.current)
        const timer = setTimeout(() => reject(new Error('turnstile timeout')), patience)
        const settle = () => {
          clearTimeout(timer)
          waiting.current = null
        }
        waiting.current = {
          resolve: token => (settle(), resolve(token)),
          reject: error => (settle(), reject(error)),
        }
        // Si antes falló (sin red, guion bloqueado), el nuevo intento de envío vuelve a probar.
        if (failed.current) start.current()
      }),
    renew: () => {
      proof.current = ''
      if (widget.current) widget.current.api.reset(widget.current.id)
    },
  }))

  useEffect(() => {
    let active = true
    const fail = () => {
      failed.current = true
      proof.current = ''
      waiting.current?.reject(new Error('turnstile'))
      return true
    }
    start.current = () => {
      failed.current = false
      if (widget.current) return widget.current.api.reset(widget.current.id)
      load().then(
        api => {
          if (!active || !box.current || widget.current) return
          const id = api.render(box.current, {
            sitekey: siteKey,
            action,
            language: locale,
            theme: 'light',
            appearance: 'interaction-only',
            // La casilla ancha mide 300 px como mínimo: en un celular angosto no cabe en la tarjeta.
            size: (box.current.parentElement?.clientWidth ?? 0) < 300 ? 'compact' : 'flexible',
            'response-field': false,
            'before-interactive-callback': () => setAsking(true),
            callback: (token: string) => {
              proof.current = token
              waiting.current?.resolve(token)
            },
            'expired-callback': () => {
              proof.current = ''
            },
            'error-callback': fail,
          })
          if (id) widget.current = { api, id }
          else fail()
        },
        () => active && fail(),
      )
    }
    start.current()
    return () => {
      active = false
      waiting.current?.reject(new Error('turnstile'))
      if (widget.current) widget.current.api.remove(widget.current.id)
      widget.current = null
      proof.current = ''
    }
  }, [siteKey, action, locale])

  return <div className="form-human" data-asking={asking || undefined} ref={box} />
}
