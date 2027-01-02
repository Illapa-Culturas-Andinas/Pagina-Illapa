import type { IncomingHttpHeaders } from 'node:http'
import { NestFactory } from '@nestjs/core'
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify'
import { LogController, type FastifyInstance } from 'fastify'
import { AppModule } from '../app.module.js'
import { readConfig, type ApiConfig } from '../core/config.js'
import { faultFilter } from '../core/fault.js'
import type { Hasher } from '../core/hasher.js'
import type { Limits } from '../core/limits.js'
import { setLog } from '../core/log.js'
import { installPanelGate } from '../core/panel.policy.js'
import { installSubmissionGate } from '../core/submission.policy.js'
import type { Telemetry } from '../core/telemetry.js'
import { installTelemetry, requestIdOf } from '../core/telemetry.gate.js'
import { HASHER, LIMITS, TELEMETRY } from '../core/tokens.js'
import { claimPath } from '../modules/claim/claim.controller.js'
import { inquiryPath } from '../modules/inquiry/inquiry.controller.js'
import { USES_REPOSITORY } from '../modules/keys/keys.controller.js'
import { installUsesGate } from '../modules/keys/uses.gate.js'
import type { UsesRepository } from '../modules/keys/uses.repository.js'

/** `logStream` es para las pruebas: recibe las líneas del registro en vez de la salida estándar. */
export async function createApp(
  config: ApiConfig = readConfig(),
  { logStream }: { logStream?: { write(line: string): void } } = {},
) {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule.with(config),
    new FastifyAdapter({
      bodyLimit: 16384,
      requestTimeout: 15000,
      trustProxy: config.trustedProxies.length ? config.trustedProxies : false,
      // Una línea JSON por suceso, con el identificador de la petición. Las líneas de «petición
      // atendida» las escribe installTelemetry, con el patrón de la ruta en vez de la dirección.
      logger: {
        level: config.telemetry.logLevel ?? 'silent',
        base: { service: config.telemetry.serviceName },
        timestamp: () => `,"time":"${new Date().toISOString()}"`,
        formatters: { level: label => ({ level: label }) },
        ...(logStream ? { stream: logStream } : {}),
      },
      logController: new LogController({ disableRequestLogging: true, requestIdLogLabel: 'request' }),
      genReqId: (request: { headers: IncomingHttpHeaders }) => requestIdOf(request.headers),
    }),
    // El cuerpo tal como llegó: la firma de los avisos del CMS se comprueba sobre él.
    { logger: false, rawBody: true },
  )
  const server = app.getHttpAdapter().getInstance() as FastifyInstance
  setLog(server.log)
  // Antes que nada: identificador, registro y traza de cada petición.
  installTelemetry(server, app.get<Telemetry>(TELEMETRY))
  // Al asistente le llega la página entera; un formulario de la web nunca ocupa tanto.
  server.addHook('onRoute', route => {
    if (route.url.startsWith('/v1/assistant/')) route.bodyLimit = 262_144
  })
  // Primero el panel: su consulta previa (CORS) no pasa por la puerta de los formularios.
  installPanelGate(server, config)
  // Los dos registros públicos pasan la misma puerta: consultas y libro de reclamaciones.
  installSubmissionGate(
    server,
    config,
    app.get<Hasher | null>(HASHER),
    [inquiryPath, claimPath].map(path => `/${path}`),
    app.get<Limits>(LIMITS),
  )
  installUsesGate(server, app.get<UsesRepository | null>(USES_REPOSITORY))
  app.useGlobalFilters(faultFilter)
  await app.init()
  return app
}

export async function bootstrap(): Promise<void> {
  const config = readConfig()
  const app = await createApp({
    ...config,
    telemetry: { ...config.telemetry, logLevel: config.telemetry.logLevel ?? 'info' },
  })
  app.enableShutdownHooks()

  const port = Number(process.env.PORT ?? '3002')
  const host = process.env.HOST ?? '127.0.0.1'
  await app.listen(port, host)
  app.getHttpAdapter().getInstance().log.info({ port }, 'API listening')
}
