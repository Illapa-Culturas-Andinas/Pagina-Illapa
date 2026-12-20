import 'reflect-metadata'
import { bootstrap } from './bootstrap/bootstrap.js'

void bootstrap().catch((error: unknown) => {
  // Una línea JSON, como el resto del registro. Los errores de configuración no llevan valores.
  const reason = error instanceof Error ? error.message : 'unknown'
  process.stderr.write(
    `${JSON.stringify({ level: 'fatal', time: new Date().toISOString(), msg: 'API startup failed', reason })}\n`,
  )
  process.exitCode = 1
})
