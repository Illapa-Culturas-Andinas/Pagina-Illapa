import type { Config } from 'payload'

type LoggerOptions = Extract<NonNullable<Config['logger']>, { options: unknown }>['options']
const redacted = '[REDACTED]'
const sqlText = /failed query:|\bparams:|\b(?:insert into|update|delete from|select)\s+["`]/i
const sensitiveKey = /email|salt|hash|password|token|secret|^(?:authorization|cookie|set-cookie|query|sql|params|parameters|detail|stack|cause|data|req|request|res|response)$/i

function sqlState(value: unknown, seen = new WeakSet<object>()): string | undefined {
  if (!value || typeof value !== 'object' || seen.has(value)) return undefined
  seen.add(value)
  const record = value as Record<string, unknown>
  if (typeof record.code === 'string' && /^[0-9A-Z]{5}$/.test(record.code)) return record.code
  return sqlState(record.cause, seen)
}

function isDatabaseError(value: Record<string, unknown>): boolean {
  return value.name === 'DrizzleQueryError' || value.name === 'DatabaseError' ||
    'query' in value || 'params' in value || sqlState(value) !== undefined ||
    typeof value.message === 'string' && sqlText.test(value.message)
}

// Sanitize before Pino derives msg from err.message or applies interpolation.
// Error messages/stacks are untrusted: deleting only err.params is insufficient.
export function sanitizeLogValue(value: unknown, seen = new WeakSet<object>(), depth = 0): unknown {
  if (typeof value === 'string') {
    return sqlText.test(value) ? 'Database operation failed; details redacted' :
      value.replace(/[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, redacted)
  }
  if (!value || typeof value !== 'object') return value
  if (depth > 8 || seen.has(value)) return redacted
  seen.add(value)
  const record = value as Record<string, unknown>
  if (isDatabaseError(record)) {
    return { type: 'DatabaseError', message: 'Database operation failed; details redacted', code: sqlState(value) }
  }
  if (value instanceof Error) {
    return { type: 'Error', message: 'Operation failed; details redacted',
      ...(typeof record.status === 'number' ? { status: record.status } : {}) }
  }
  if (Array.isArray(value)) return value.map(item => sanitizeLogValue(item, seen, depth + 1))
  return Object.fromEntries(Object.entries(record).map(([key, item]) =>
    [key, sensitiveKey.test(key) ? redacted : sanitizeLogValue(item, seen, depth + 1)]))
}

export const safeLoggerOptions: LoggerOptions = {
  hooks: {
    logMethod(args, method) {
      const safeArgs = args.map(value => sanitizeLogValue(value)) as Parameters<typeof method>
      method.apply(this, safeArgs)
    },
  },
}

// Payload's `run` command prints uncaught errors directly to console. Owned
// operational scripts handle that path explicitly, including init/destroy.
export async function reportCliFailure(operation: string, error: unknown): Promise<never> {
  await new Promise<void>(resolve => {
    process.stderr.write(JSON.stringify({ operation, err: sanitizeLogValue(error) }) + '\n', () => resolve())
  })
  // Payload's bin calls process.exit(0) after a script returns, overriding exitCode.
  process.exit(1)
}
