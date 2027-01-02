import { bearerMatches, bearerToken, safeEqual } from '@platform/kernel/secret'
import type { FastifyReply, FastifyRequest } from 'fastify'
import type { ApiConfig } from '../../core/config.js'
import { ApiFault, open, stored } from '../../core/fault.js'
import type { Hasher } from '../../core/hasher.js'
import type { Limits } from '../../core/limits.js'
import { failure, log } from '../../core/log.js'
import type { KeyItem, Scope } from './keys.contract.js'
import type { KeysRepository } from './keys.repository.js'
import { hashOf, idOf } from './keys.secret.js'
import './uses.gate.js'

/** Quién llama, ya comprobado. */
export type Caller = Pick<KeyItem, 'id' | 'name' | 'scopes' | 'sites' | 'test' | 'rateLimit' | 'expiresAt'>

/** Claves equivocadas que se admiten por minuto desde una misma dirección. */
const failuresPerMinute = 30

/** El CRM con su clave de configuración (`CRM_API_KEY`), anterior a las del panel: solo lee leads. */
const crm: Caller = {
  id: 'crm',
  name: 'CRM',
  scopes: ['leads:read'],
  sites: null,
  test: false,
  rateLimit: 120,
  expiresAt: null,
}

/**
 * Puerta de la API para otros sistemas: clave válida, dentro de su límite y con el permiso que pide la ruta.
 * No responde a CORS: estas claves no deben estar en un navegador.
 */
export class KeyGuard {
  private readonly requests
  private readonly failures

  constructor(
    private readonly config: Pick<ApiConfig, 'crmKey' | 'sites'>,
    private readonly keys: Pick<KeysRepository, 'active' | 'used'> | null,
    limits: Limits,
    private readonly hasher: Pick<Hasher, 'hash'> | null = null,
  ) {
    this.requests = limits.limiter({ limit: crm.rateLimit })
    this.failures = limits.limiter({ limit: failuresPerMinute })
  }

  async admit(request: FastifyRequest, reply: FastifyReply, scope?: Scope): Promise<Caller> {
    const caller = await this.identify(request.headers.authorization)
    const origin = this.hasher?.hash(request.ip)
    if (!caller) {
      // Quien prueba claves deja de recibir respuesta útil. La dirección se cuenta por su huella.
      if (!(await this.failures.allow(`key-failed:${hashOf(request.ip)}`))) throw limited(reply)
      if (origin) request.use = { keyId: idOf(bearerToken(request.headers.authorization)), origin }
      throw new ApiFault('invalid_key', 401)
    }
    if (origin) request.use = { keyId: caller.id, origin }
    // Desde aquí, las líneas del registro de esta petición dicen qué clave la hizo.
    if (request.scope) request.scope.log = request.log.child({ key: caller.id })
    if (!(await this.requests.allow(`key:${caller.id}`, caller.rateLimit))) throw limited(reply)
    if (scope && !caller.scopes.includes(scope)) throw new ApiFault('insufficient_scope', 403)
    return caller
  }

  /** Mercados de la petición: el que pide, si su clave lo abarca, o todos los de la clave. */
  sites(caller: Caller, asked?: string): string[] {
    const allowed = caller.sites ?? this.config.sites
    if (asked === undefined) return allowed
    if (!allowed.includes(asked)) throw new ApiFault('site_denied', 403)
    return [asked]
  }

  private async identify(authorization: string | undefined): Promise<Caller | null> {
    if (bearerMatches(authorization, this.config.crmKey, 32)) return crm
    const key = bearerToken(authorization)
    const id = idOf(key)
    if (!id) return null
    const keys = open(this.keys)
    const found = await stored(() => keys.active(id))
    if (!found || !safeEqual(found.hash, hashOf(key))) return null
    // Que no se pueda anotar el uso no impide atender la petición.
    await keys.used(id).catch((error: unknown) => log().warn(failure(error), 'key use not recorded'))
    return found.item
  }
}

function limited(reply: FastifyReply) {
  void reply.header('Retry-After', '60')
  return new ApiFault('rate_limited', 429)
}
