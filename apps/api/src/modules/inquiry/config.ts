export interface InquiryConfig {
  enabled: boolean
  sites: string[]
  origins: string[]
  databaseUrl?: string
  hashSecret?: string
  trustedProxies: string[]
  rateLimit: number
  retentionDays?: number
}

export function readConfig(env = process.env): InquiryConfig {
  const list = (key: string) => (env[key] ?? '').split(',').map(s => s.trim()).filter(Boolean)
  const positive = (value: string | undefined, fallback?: number) => {
    if (value === undefined) return fallback
    const n = Number(value)
    if (!Number.isSafeInteger(n) || n < 1 || n > 36500) throw new Error('Invalid inquiry configuration')
    return n
  }
  const config: InquiryConfig = {
    enabled: env.INQUIRY_CAPTURE_ENABLED === 'true',
    sites: list('INQUIRY_SITE_IDS'), origins: list('INQUIRY_ORIGINS'),
    databaseUrl: env.INQUIRY_DATABASE_URL, hashSecret: env.INQUIRY_HASH_SECRET,
    trustedProxies: list('INQUIRY_TRUSTED_PROXIES'),
    rateLimit: positive(env.INQUIRY_RATE_LIMIT, 10)!,
    retentionDays: positive(env.INQUIRY_RETENTION_DAYS),
  }
  for (const origin of config.origins) {
    const url = new URL(origin)
    if (!['https:', 'http:'].includes(url.protocol) || url.origin !== origin) throw new Error('Invalid inquiry configuration')
  }
  if (config.trustedProxies.some(p => !/^[a-fA-F0-9.:/]+$/.test(p))) throw new Error('Invalid inquiry configuration')
  if (config.enabled && (!config.databaseUrl || (config.hashSecret?.length ?? 0) < 32)) throw new Error('Invalid inquiry configuration')
  return config
}
