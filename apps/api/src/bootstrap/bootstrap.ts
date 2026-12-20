import { NestFactory } from '@nestjs/core'
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify'
import { AppModule } from '../app.module.js'
import { HttpException, Module, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common'
import { Pool } from 'pg'
import { readConfig, type InquiryConfig } from '../modules/inquiry/config.js'
import { OutboxWorker } from '../modules/inquiry/delivery.js'
import { mailDelivery, readNotifyConfig } from '../modules/inquiry/notify.js'
import { InquiryStore } from '../modules/inquiry/store.js'
import { INQUIRY_CONFIG, INQUIRY_STORE, InquiryController, installInquiryHooks } from '../modules/inquiry/http.js'
import { ApiFault } from '../shared/fault.js'
import { ClaimController, CLAIM_MAIL, CLAIM_STORE } from '../modules/claim/http.js'
import { claimMailer, readProvider } from '../modules/claim/notify.js'
import { ClaimStore } from '../modules/claim/store.js'
import type { FastifyInstance, FastifyReply } from 'fastify'

export async function createApp(config: InquiryConfig = readConfig()) {
  const pool = config.enabled
    ? new Pool({ connectionString: config.databaseUrl, max: 10, connectionTimeoutMillis: 3000, query_timeout: 10000 })
    : null
  // Idle pool failures must not become unhandled errors containing database metadata.
  pool?.on('error', () => {})
  const store = pool ? new InquiryStore(pool, config.hashSecret!) : null
  const notify = pool ? readNotifyConfig() : undefined
  const claims = pool && store ? new ClaimStore(pool, value => store.hash(value)) : null
  @Module({
    imports: [AppModule],
    controllers: [InquiryController, ClaimController],
    providers: [
      { provide: INQUIRY_CONFIG, useValue: config },
      { provide: INQUIRY_STORE, useValue: store },
      { provide: CLAIM_STORE, useValue: claims },
      { provide: CLAIM_MAIL, useValue: Boolean(notify) },
    ],
  })
  class ApiModule {}
  const app = await NestFactory.create<NestFastifyApplication>(
    ApiModule,
    new FastifyAdapter({
      bodyLimit: 16384,
      requestTimeout: 15000,
      trustProxy: config.trustedProxies.length ? config.trustedProxies : false,
      logger: false,
    }),
    { logger: false },
  )
  const server = app.getHttpAdapter().getInstance() as FastifyInstance
  installInquiryHooks(server, config, store)
  // Aviso a ventas: un trabajador vacía la cola de entrega cada pocos segundos y reintenta lo que falle.
  if (pool && notify) {
    const worker = new OutboxWorker(pool, mailDelivery(notify))
    // El libro de reclamaciones envía por el mismo servidor la copia de cada hoja y su respuesta.
    const send = claimMailer(notify, readProvider())
    const timer = setInterval(() => {
      void (async () => {
        try {
          while (await worker.runOne());
          while (claims && (await claims.mailOne(send)));
        } catch {
          /* se reintenta en la siguiente vuelta */
        }
      })()
    }, 15000)
    timer.unref()
    server.addHook('onClose', async () => {
      clearInterval(timer)
    })
  }
  if (pool)
    server.addHook('onClose', async () => {
      await pool.end()
    })
  const filter: ExceptionFilter = {
    catch(error: unknown, host: ArgumentsHost) {
      const reply = host.switchToHttp().getResponse<FastifyReply>()
      // Never serialize framework exceptions, SQL errors or submitted values.
      const rawStatus = error instanceof HttpException ? error.getStatus() : 503
      const status = error instanceof ApiFault || [400, 403, 404, 413, 415].includes(rawStatus) ? rawStatus : 503
      void reply.code(status).send({
        code: error instanceof ApiFault ? error.code : status === 503 ? 'temporarily_unavailable' : 'invalid_request',
      })
    },
  }
  app.useGlobalFilters(filter)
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
