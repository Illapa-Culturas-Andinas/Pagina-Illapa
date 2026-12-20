import { NestFactory } from '@nestjs/core'
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify'
import type { FastifyInstance } from 'fastify'
import { AppModule } from '../app.module.js'
import { readConfig, type ApiConfig } from '../core/config.js'
import { faultFilter } from '../core/fault.js'
import type { Hasher } from '../core/hasher.js'
import { installPanelGate } from '../core/panel.policy.js'
import { installSubmissionGate } from '../core/submission.policy.js'
import { HASHER } from '../core/tokens.js'
import { claimPath } from '../modules/claim/claim.controller.js'
import { inquiryPath } from '../modules/inquiry/inquiry.controller.js'

export async function createApp(config: ApiConfig = readConfig()) {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule.with(config),
    new FastifyAdapter({
      bodyLimit: 16384,
      requestTimeout: 15000,
      trustProxy: config.trustedProxies.length ? config.trustedProxies : false,
      logger: false,
    }),
    // El cuerpo tal como llegó: la firma de los avisos del CMS se comprueba sobre él.
    { logger: false, rawBody: true },
  )
  const server = app.getHttpAdapter().getInstance() as FastifyInstance
  // Primero el panel: su consulta previa (CORS) no pasa por la puerta de los formularios.
  installPanelGate(server, config)
  // Los dos registros públicos pasan la misma puerta: consultas y libro de reclamaciones.
  installSubmissionGate(
    server,
    config,
    app.get<Hasher | null>(HASHER),
    [inquiryPath, claimPath].map(path => `/${path}`),
  )
  app.useGlobalFilters(faultFilter)
  await app.init()
  return app
}

export async function bootstrap(): Promise<void> {
  const app = await createApp()
  app.enableShutdownHooks()

  const port = Number(process.env.PORT ?? '3002')
  const host = process.env.HOST ?? '127.0.0.1'
  await app.listen(port, host)
}
