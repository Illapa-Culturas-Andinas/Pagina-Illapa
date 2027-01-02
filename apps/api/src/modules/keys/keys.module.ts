import { Global, Module } from '@nestjs/common'
import type { Pool } from 'pg'
import type { ApiConfig } from '../../core/config.js'
import type { Hasher } from '../../core/hasher.js'
import { hourMs, recurring } from '../../core/job.js'
import type { Limits } from '../../core/limits.js'
import type { Telemetry } from '../../core/telemetry.js'
import { API_CONFIG, DATABASE, HASHER, LIMITS, TELEMETRY } from '../../core/tokens.js'
import { KEYS_REPOSITORY, KeysController, OwnKeyController, USES_REPOSITORY } from './keys.controller.js'
import { KeyGuard } from './keys.guard.js'
import { KeysRepository } from './keys.repository.js'
import { UsesRepository } from './uses.repository.js'

/** Días que se conserva el registro de uso: bastan para investigar un abuso y no se acumula para siempre. */
const usesDays = 90

/** Claves de otros sistemas. Global: los módulos que ellos usan comprueban la clave con `KeyGuard`. */
@Global()
@Module({
  controllers: [KeysController, OwnKeyController],
  providers: [
    {
      provide: KEYS_REPOSITORY,
      useFactory: (pool: Pool | null) => (pool ? new KeysRepository(pool) : null),
      inject: [DATABASE],
    },
    {
      provide: USES_REPOSITORY,
      useFactory: (pool: Pool | null) => (pool ? new UsesRepository(pool) : null),
      inject: [DATABASE],
    },
    {
      provide: KeyGuard,
      useFactory: (config: ApiConfig, keys: KeysRepository | null, limits: Limits, hasher: Hasher | null) =>
        new KeyGuard(config, keys, limits, hasher),
      inject: [API_CONFIG, KEYS_REPOSITORY, LIMITS, HASHER],
    },
    {
      provide: Symbol('key uses purge'),
      useFactory: (uses: UsesRepository | null, telemetry: Telemetry) =>
        recurring(hourMs, uses ? () => uses.purge(usesDays) : null, telemetry.jobFailed('key-uses-purge')),
      inject: [USES_REPOSITORY, TELEMETRY],
    },
  ],
  exports: [KeyGuard],
})
export class KeysModule {}
