import { Global, Module } from '@nestjs/common'
import type { Pool } from 'pg'
import type { ApiConfig } from '../../core/config.js'
import type { Limits } from '../../core/limits.js'
import { API_CONFIG, DATABASE, LIMITS } from '../../core/tokens.js'
import { KEYS_REPOSITORY, KeysController, OwnKeyController } from './keys.controller.js'
import { KeyGuard } from './keys.guard.js'
import { KeysRepository } from './keys.repository.js'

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
      provide: KeyGuard,
      useFactory: (config: ApiConfig, keys: KeysRepository | null, limits: Limits) =>
        new KeyGuard(config, keys, limits),
      inject: [API_CONFIG, KEYS_REPOSITORY, LIMITS],
    },
  ],
  exports: [KeyGuard],
})
export class KeysModule {}
