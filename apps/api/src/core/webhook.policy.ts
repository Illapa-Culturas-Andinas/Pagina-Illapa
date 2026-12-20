import { verifyBody, webhookAudience } from '@platform/kernel/token'
import type { RawBodyRequest } from '@nestjs/common'
import type { FastifyRequest } from 'fastify'
import type { ApiConfig } from './config.js'
import { ApiFault } from './fault.js'

/**
 * Un aviso (webhook) solo se acepta si su firma, en `X-Platform-Signature`, la hizo el CMS para
 * este servicio, hace menos de un minuto y sobre el cuerpo exacto que llegó. Si no, 403.
 */
export function assertSigned(request: RawBodyRequest<FastifyRequest>, config: Pick<ApiConfig, 'tokenSecret'>): void {
  const signature = request.headers['x-platform-signature']
  const body = request.rawBody
  if (typeof signature !== 'string' || !body || !verifyBody(signature, body, config.tokenSecret, webhookAudience))
    throw new ApiFault('forbidden', 403)
}
