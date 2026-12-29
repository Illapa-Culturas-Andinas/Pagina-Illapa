import {
  Global,
  Inject,
  Module,
  type DynamicModule,
  type OnApplicationShutdown,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common'
import type { Pool } from 'pg'
import type { ApiConfig } from './config.js'
import { openPool } from './database.js'
import { Hasher } from './hasher.js'
import { HumanCheck } from './human.policy.js'
import { every } from './job.js'
import { Limits } from './limits.js'
import { readMailConfig } from './mail.client.js'
import { Telemetry } from './telemetry.js'
import { API_CONFIG, DATABASE, HASHER, HUMAN, LIMITS, MAIL, TELEMETRY } from './tokens.js'

/** Núcleo común a todos los módulos: configuración, base de datos, huellas, correo, límites y observabilidad. */
@Global()
@Module({})
export class CoreModule implements OnModuleInit, OnModuleDestroy, OnApplicationShutdown {
  private stop?: () => void

  constructor(
    @Inject(DATABASE) private readonly pool: Pool | null,
    @Inject(LIMITS) private readonly limits: Limits,
    @Inject(TELEMETRY) private readonly telemetry: Telemetry,
  ) {}

  static with(config: ApiConfig): DynamicModule {
    return {
      module: CoreModule,
      providers: [
        { provide: API_CONFIG, useValue: config },
        { provide: DATABASE, useFactory: () => openPool(config) },
        { provide: HASHER, useFactory: () => (config.enabled ? new Hasher(config.hashSecret!) : null) },
        { provide: MAIL, useFactory: () => (config.enabled ? readMailConfig() : undefined) },
        { provide: TELEMETRY, useFactory: () => new Telemetry(config.telemetry) },
        {
          provide: HUMAN,
          useFactory: ({ observe }: Telemetry) => new HumanCheck(config.turnstile, observe),
          inject: [TELEMETRY],
        },
        { provide: LIMITS, useFactory: (pool: Pool | null) => new Limits(pool), inject: [DATABASE] },
      ],
      exports: [API_CONFIG, DATABASE, HASHER, HUMAN, LIMITS, MAIL, TELEMETRY],
    }
  }

  /** Cada minuto se borran las ventanas vencidas: la tabla de límites no crece. */
  onModuleInit() {
    if (this.pool) this.stop = every(60_000, () => this.limits.purge(), this.telemetry.jobFailed('limit-cleanup'))
  }

  onModuleDestroy() {
    this.stop?.()
  }

  /** Después de que los módulos detengan sus trabajos. */
  async onApplicationShutdown() {
    await this.pool?.end()
    // Lo último: envía las trazas que queden por salir.
    await this.telemetry.shutdown()
  }
}
