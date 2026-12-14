import pg from 'pg'
import process from 'node:process'
import { readConfig } from '../dist/modules/inquiry/config.js'
import { InquiryStore } from '../dist/modules/inquiry/store.js'

let pool
try {
  const config = readConfig()
  if (!config.enabled || config.retentionDays === undefined) {
    process.stdout.write('Inquiry purge disabled\n')
  } else {
    pool = new pg.Pool({ connectionString: config.databaseUrl, connectionTimeoutMillis: 3000 })
    const count = await new InquiryStore(pool, config.hashSecret).purge(config.retentionDays)
    process.stdout.write(`Inquiry purge count: ${count}\n`)
  }
} catch {
  process.stderr.write('Inquiry purge failed\n')
  process.exitCode = 1
} finally {
  await pool?.end()
}
