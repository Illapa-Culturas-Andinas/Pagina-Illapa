import { readConfig } from './config.js'
import { createServer } from './server.js'

try {
  const server = await createServer(readConfig())
  for (const signal of ['SIGTERM', 'SIGINT'] as const) process.once(signal, () => void server.close())
  await server.listen({ port: Number(process.env.PORT ?? '3005'), host: process.env.HOST ?? '127.0.0.1' })
} catch (error) {
  const reason = error instanceof Error ? error.message : 'unknown'
  process.stderr.write(
    `${JSON.stringify({ level: 'fatal', time: new Date().toISOString(), msg: 'Images startup failed', reason })}\n`,
  )
  process.exitCode = 1
}
