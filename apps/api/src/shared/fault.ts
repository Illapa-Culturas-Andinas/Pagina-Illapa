import { HttpException } from '@nestjs/common'

/** Error de la API con un código estable para el cliente; nunca lleva detalles internos. */
export class ApiFault extends HttpException {
  constructor(
    readonly code: string,
    status: number,
  ) {
    super({ code }, status)
  }
}
