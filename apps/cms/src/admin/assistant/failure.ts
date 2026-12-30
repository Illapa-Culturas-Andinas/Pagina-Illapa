import type { messagesFor } from '../shared/messages.ts'

type Text = ReturnType<typeof messagesFor>

/** Lo que devolvió la API, o un error con el código que dio (`timeout`, `busy`…). */
export async function result<T>(call: Promise<{ data?: T; error?: { code?: string } }>): Promise<T> {
  const { data, error } = await call
  if (!data) throw new Error(error?.code ?? 'error')
  return data
}

/** Por qué no respondió el asistente, dicho para quien usa el panel. */
export function explain(failure: unknown, text: Text): string {
  const code = failure instanceof Error ? failure.message : ''
  const known: Record<string, string> = {
    timeout: text.assistantTimeout,
    rate_limited: text.assistantLimit,
    busy: text.assistantBusy,
    assistant_off: text.assistantOff,
    assistant_credit: text.assistantCredit,
    assistant_key: text.assistantKey,
    assistant_overloaded: text.assistantOverloaded,
  }
  return known[code] ?? text.assistantError
}
