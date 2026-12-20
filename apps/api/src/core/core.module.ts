import { Global, Inject, Module, type DynamicModule, type OnApplicationShutdown } from '@nestjs/common'
import type { Pool } from 'pg'
import type { ApiConfig } from './config.js'
import { openPool } from './database.js'
import { Hasher } from './hasher.js'
import { readMailConfig } from './mail.client.js'
import { API_CONFIG, DATABASE, HASHER, MAIL } from './tokens.js'

/** Núcleo común a todos los módulos: configuración, base de datos, huellas y correo. */
@Global()
@Module({})
export class CoreModule implements OnApplicationShutdown {
  constructor(@Inject(DATABASE) private readonly pool: Pool | null) {}

  static with(config: ApiConfig): DynamicModule {
    return {
      module: CoreModule,
      providers: [
        { provide: API_CONFIG, useValue: config },
        { provide: DATABASE, useFactory: () => openPool(config) },
        { provide: HASHER, useFactory: () => (config.enabled ? new Hasher(config.hashSecret!) : null) },
        { provide: MAIL, useFactory: () => (config.enabled ? readMailConfig() : undefined) },
      ],
      exports: [API_CONFIG, DATABASE, HASHER, MAIL],
    }
  }

  /** Después de que los módulos detengan sus trabajos. */
  async onApplicationShutdown() {
    await this.pool?.end()
  }
}
