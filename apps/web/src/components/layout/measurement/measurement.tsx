'use client'
import { useEffect, useRef, useSyncExternalStore } from 'react'
import {
  saveAnswer,
  savedAnswer,
  startMeasurement,
  type Answer,
  type Measurement as Tools,
} from '../../../lib/measurement'
import './measurement.css'

type Text = { title: string; body: string; accept: string; reject: string }

const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
const answerWith = (answer: Answer) => {
  saveAnswer(window, answer)
  for (const listener of listeners) listener()
}

/** Pregunta una vez si se puede medir la visita y, solo con un sí, carga las herramientas del sitio. */
export function Measurement({ tools, text }: { tools: Tools; text: Text }) {
  const started = useRef(false)
  // En el servidor no se sabe la respuesta: el aviso aparece después, sin parpadear a quien ya contestó.
  const answer = useSyncExternalStore<Answer | null | undefined>(
    subscribe,
    () => savedAnswer(window),
    () => undefined,
  )
  useEffect(() => {
    if (answer !== 'yes' || started.current) return
    started.current = true
    startMeasurement(window, tools)
  }, [answer, tools])

  if (answer !== null) return null
  return (
    <section className="measurement" aria-labelledby="measurement-title">
      <h2 id="measurement-title">{text.title}</h2>
      <p>{text.body}</p>
      <div className="measurement__actions">
        <button type="button" className="button button--outline" onClick={() => answerWith('no')}>
          {text.reject}
        </button>
        <button type="button" className="button button--outline" onClick={() => answerWith('yes')}>
          {text.accept}
        </button>
      </div>
    </section>
  )
}

/** Enlace del pie para cambiar la respuesta. Recarga la página: una herramienta ya cargada no se puede quitar. */
export function MeasurementChoice({ label }: { label: string }) {
  return (
    <button
      type="button"
      className="measurement-choice"
      onClick={() => {
        saveAnswer(window, null)
        window.location.reload()
      }}
    >
      {label}
    </button>
  )
}
