import { Global, Inject, Module, type DynamicModule, type OnApplicationShutdown } from '@nestjs/common'
import type { Pool } from 'pg'
import type { ApiConfig } from './config.js'
import { openPool } from './database.js'
import { Hasher } from './hasher.js'
import { readMailConfig } from './mail.client.js'
import { Telemetry } from './telemetry.js'
import { API_CONFIG, DATABASE, HASHER, MAIL, TELEMETRY } from './tokens.js'

/** Núcleo común a todos los módulos: configuración, base de datos, huellas, correo y observabilidad. */
@Global()
@Module({})
export class CoreModule implements OnApplicationShutdown {
  constructor(
    @Inject(DATABASE) private readonly pool: Pool | null,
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
      ],
      exports: [API_CONFIG, DATABASE, HASHER, MAIL, TELEMETRY],
    }
  }

  /** Después de que los módulos detengan sus trabajos. */
  async onApplicationShutdown() {
    await this.pool?.end()
    // Lo último: envía las trazas que queden por salir.
    await this.telemetry.shutdown()
  }
}
