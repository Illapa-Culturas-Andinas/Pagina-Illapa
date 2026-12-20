import pg from 'pg'
import process from 'node:process'
import { readConfig } from '../dist/core/config.js'
import { Hasher } from '../dist/core/hasher.js'
import { AssistantAuditRepository } from '../dist/modules/assistant/assistant.repository.js'
import { InquiryRepository } from '../dist/modules/inquiry/inquiry.repository.js'

let pool
try {
  const config = readConfig()
  if (!config.enabled || config.retentionDays === undefined) {
    process.stdout.write('Inquiry purge disabled\n')
  } else {
    pool = new pg.Pool({ connectionString: config.databaseUrl, connectionTimeoutMillis: 3000 })
    const count = await new InquiryRepository(pool, new Hasher(config.hashSecret)).purge(config.retentionDays)
    process.stdout.write(`Inquiry purge count: ${count}\n`)
    const audit = await new AssistantAuditRepository(pool).purge(config.retentionDays)
    process.stdout.write(`Assistant audit purge count: ${audit}\n`)
  }
} catch {
  process.stderr.write('Inquiry purge failed\n')
  process.exitCode = 1
} finally {
  await pool?.end()
}
