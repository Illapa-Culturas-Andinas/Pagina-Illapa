import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Query, Req, Res } from '@nestjs/common'
import type { FastifyReply, FastifyRequest } from 'fastify'
import type { ApiConfig } from '../../core/config.js'
import { ApiFault, open, stored } from '../../core/fault.js'
import { log } from '../../core/log.js'
import { assertAdmin, assertPanel } from '../../core/panel.policy.js'
import { API_CONFIG } from '../../core/tokens.js'
import { validateNewKey, validateUses } from './keys.contract.js'
import { KeyGuard } from './keys.guard.js'
import type { KeysRepository, Owner } from './keys.repository.js'
import { hashOf, newKey } from './keys.secret.js'
import type { UsesRepository } from './uses.repository.js'

export const KEYS_REPOSITORY = Symbol('keys repository')
export const USES_REPOSITORY = Symbol('key uses repository')

/**
 * Las claves, desde el panel. Un administrador gestiona todas; un programador del equipo, las suyas.
 */
@Controller('v1/keys')
export class KeysController {
  constructor(
    @Inject(API_CONFIG) private readonly config: Pick<ApiConfig, 'tokenSecret' | 'sites'>,
    @Inject(KEYS_REPOSITORY) private readonly keys: KeysRepository | null,
    @Inject(USES_REPOSITORY) private readonly uses: UsesRepository | null,
  ) {}

  @Get()
  async list(@Req() request: FastifyRequest) {
    const { owner } = this.member(request)
    const keys = open(this.keys)
    return { version: '1', items: await stored(() => keys.list(owner?.id)) }
  }

  /** Qué se hizo con las claves y qué se sale de lo normal. */
  @Get('uses')
  async used(@Req() request: FastifyRequest, @Query() query: object) {
    const { owner } = this.member(request)
    const uses = open(this.uses)
    const asked: unknown = { ...query }
    if (!validateUses(asked)) throw new ApiFault('invalid_request', 400)
    const [items, signals] = await stored(() =>
      Promise.all([
        uses.list(asked.days, { owner: owner?.id, keyId: asked.keyId }),
        uses.signals({ owner: owner?.id }),
      ]),
    )
    return { version: '1', items, signals }
  }

  /** La clave completa solo sale en esta respuesta. */
  @Post()
  async create(@Req() request: FastifyRequest, @Body() body: unknown) {
    const { by, owner } = this.member(request)
    const keys = open(this.keys)
    if (!validateNewKey(body) || body.sites?.some(site => !this.config.sites.includes(site)))
      throw new ApiFault('invalid_request', 400)
    // La clave de una persona siempre caduca, y los datos de clientes reales los abre un administrador.
    if (owner && body.expiresInDays === null) throw new ApiFault('invalid_request', 400)
    if (owner && !body.test && body.scopes.includes('leads:read')) throw new ApiFault('needs_admin', 403)
    const { id, key } = newKey(body.test)
    const item = await stored(() => keys.create(id, hashOf(key), body, by, owner))
    log().info({ key: id, by, scopes: item.scopes }, 'api key created')
    return { version: '1', item, secret: key }
  }

  @Delete(':id')
  @HttpCode(204)
  async revoke(@Req() request: FastifyRequest, @Param('id') id: string) {
    const { by, owner } = this.member(request)
    const keys = open(this.keys)
    if (!(await stored(() => keys.revoke(id, by, owner?.id)))) throw new ApiFault('not_found', 404)
    log().info({ key: id, by }, 'api key revoked')
  }

  /** Todas las de una persona: lo pide el CMS cuando deja el equipo de desarrollo. */
  @Delete('of/:owner')
  @HttpCode(204)
  async revokeOf(@Req() request: FastifyRequest, @Param('owner') person: string) {
    const { sub } = assertAdmin(request, this.config)
    const keys = open(this.keys)
    const count = await stored(() => keys.revokeOf(person, sub))
    log().info({ owner: person, by: sub, count }, 'api keys of a person revoked')
  }

  /** Quién llama desde el panel. Con `owner`, solo alcanza a sus propias claves. */
  private member(request: FastifyRequest): { by: string; owner?: Owner } {
    const claims = assertPanel(request, this.config)
    if (claims.role === 'admin') return { by: claims.sub }
    if (claims.api !== 'own') throw new ApiFault('forbidden', 403)
    return { by: claims.sub, owner: { id: claims.sub, name: String(claims.name ?? claims.sub).slice(0, 120) } }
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
