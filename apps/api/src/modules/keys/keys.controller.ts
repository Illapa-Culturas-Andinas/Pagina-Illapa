import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Req, Res } from '@nestjs/common'
import type { FastifyReply, FastifyRequest } from 'fastify'
import type { ApiConfig } from '../../core/config.js'
import { ApiFault, open, stored } from '../../core/fault.js'
import { log } from '../../core/log.js'
import { assertAdmin } from '../../core/panel.policy.js'
import { API_CONFIG } from '../../core/tokens.js'
import { validateNewKey } from './keys.contract.js'
import { KeyGuard } from './keys.guard.js'
import type { KeysRepository } from './keys.repository.js'
import { hashOf, newKey } from './keys.secret.js'

export const KEYS_REPOSITORY = Symbol('keys repository')

/** Las claves, para los administradores del panel. */
@Controller('v1/keys')
export class KeysController {
  constructor(
    @Inject(API_CONFIG) private readonly config: Pick<ApiConfig, 'tokenSecret' | 'sites'>,
    @Inject(KEYS_REPOSITORY) private readonly keys: KeysRepository | null,
  ) {}

  @Get()
  async list(@Req() request: FastifyRequest) {
    assertAdmin(request, this.config)
    const keys = open(this.keys)
    return { version: '1', items: await stored(() => keys.list()) }
  }

  /** La clave completa solo sale en esta respuesta. */
  @Post()
  async create(@Req() request: FastifyRequest, @Body() body: unknown) {
    const { sub } = assertAdmin(request, this.config)
    const keys = open(this.keys)
    if (!validateNewKey(body) || body.sites?.some(site => !this.config.sites.includes(site)))
      throw new ApiFault('invalid_request', 400)
    const { id, key } = newKey(body.test)
    const item = await stored(() => keys.create(id, hashOf(key), body, sub))
    log().info({ key: id, by: sub, scopes: item.scopes }, 'api key created')
    return { version: '1', item, secret: key }
  }

  @Delete(':id')
  @HttpCode(204)
  async revoke(@Req() request: FastifyRequest, @Param('id') id: string) {
    const { sub } = assertAdmin(request, this.config)
    const keys = open(this.keys)
    if (!(await stored(() => keys.revoke(id, sub)))) throw new ApiFault('not_found', 404)
    log().info({ key: id, by: sub }, 'api key revoked')
  }
}

/** Lo que otro sistema puede saber de su propia clave. */
@Controller('v1/key')
export class OwnKeyController {
  constructor(@Inject(KeyGuard) private readonly guard: KeyGuard) {}

  @Get()
  async read(@Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const caller = await this.guard.admit(request, reply)
    const { name, scopes, test, rateLimit, expiresAt } = caller
    return { version: '1', item: { name, scopes, sites: this.guard.sites(caller), test, rateLimit, expiresAt } }
  }
}
