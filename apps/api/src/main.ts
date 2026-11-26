import 'reflect-metadata'
import { bootstrap } from './bootstrap/bootstrap.js'

void bootstrap().catch(() => {
  process.stderr.write('API startup failed\n')
  process.exitCode = 1
})
