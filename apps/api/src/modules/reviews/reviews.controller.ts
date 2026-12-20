import { Controller, Get, Header, Inject, Query, Req, Res } from '@nestjs/common'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { ApiFault } from '../../core/fault.js'
import { validateQuery, type ReviewsPage } from './reviews.contract.js'
import { ReviewsPolicy } from './reviews.policy.js'
import { ReviewsService } from './reviews.service.js'

@Controller()
export class ReviewsController {
  constructor(
    @Inject(ReviewsPolicy) private readonly policy: ReviewsPolicy,
    @Inject(ReviewsService) private readonly reviews: ReviewsService,
  ) {}

  /** La pide el navegador del visitante, nunca el servidor de la web: no debe acabar en el HTML. */
  @Get('v1/reviews')
  async read(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @Query() query: unknown,
  ): Promise<ReviewsPage> {
    this.policy.admit(request, reply)
    const asked = { ...(query as object) }
    if (!validateQuery(asked)) throw new ApiFault('invalid_request', 400)
    return this.reviews.page(asked)
  }

  /** Ningún rastreador debe leer esta API: lo exige Tripadvisor para las reseñas y nada aquí es para buscadores. */
  @Get('robots.txt')
  @Header('Content-Type', 'text/plain; charset=utf-8')
  robots(): string {
    return 'User-agent: *\nDisallow: /\n'
  }
}
