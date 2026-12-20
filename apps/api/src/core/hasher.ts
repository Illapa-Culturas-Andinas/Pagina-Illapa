import { createHmac } from 'node:crypto'

/** Huella con clave (HMAC-SHA256): así no se guardan en claro ni la IP ni las claves de idempotencia. */
export class Hasher {
  constructor(private readonly secret: string) {}

  hash(value: string): string {
    return createHmac('sha256', this.secret).update(value).digest('hex')
  }
}
