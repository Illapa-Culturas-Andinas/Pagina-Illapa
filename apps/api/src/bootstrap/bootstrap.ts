import { NestFactory } from '@nestjs/core'
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify'
import { AppModule } from '../app.module.js'

export async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter(),
    { logger: ['error', 'warn', 'log'] },
  )
  app.enableShutdownHooks()

  const port = Number(process.env.PORT ?? '3002')
  const host = process.env.HOST ?? '127.0.0.1'
  await app.listen(port, host)
}
