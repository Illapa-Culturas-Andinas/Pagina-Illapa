import { Controller, Get, Inject, Param, Query, Req, Res } from '@nestjs/common'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { ApiFault } from '../../core/fault.js'
import { KeyGuard } from '../keys/keys.guard.js'
import { validCategories, validId, validPages, validTours, type ListQuery } from './content.contract.js'
import { ContentService } from './content.service.js'

/** Contenido publicado, para otros sistemas. Todas las rutas piden una clave con `content:read`. */
@Controller('v1')
export class ContentController {
  constructor(
    @Inject(KeyGuard) private readonly guard: KeyGuard,
    @Inject(ContentService) private readonly content: ContentService,
  ) {}

  @Get('sites')
  async sites(@Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return this.content.sites(await this.scope(request, reply))
  }

  @Get('categories')
  async categories(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @Query() query: object,
  ) {
    const { sites } = await this.query(request, reply, query, validCategories)
    return this.content.categories(sites)
  }

  @Get('tours')
  async tours(@Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply, @Query() query: object) {
    const { sites, asked } = await this.query(request, reply, query, validTours)
    return this.content.tours(sites, asked)
  }

  @Get('tours/:id')
  async tour(@Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply, @Param() path: object) {
    return this.content.tour(await this.scope(request, reply), idFrom(path))
  }

  @Get('pages')
  async pages(@Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply, @Query() query: object) {
    const { sites, asked } = await this.query(request, reply, query, validPages)
    return this.content.pages(sites, asked)
  }

  @Get('pages/:id')
  async page(@Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply, @Param() path: object) {
    return this.content.page(await this.scope(request, reply), idFrom(path))
  }

  /** Los mercados que abarca la clave, o uno de ellos. */
  private async scope(request: FastifyRequest, reply: FastifyReply, siteId?: string) {
    return this.guard.sites(await this.guard.admit(request, reply, 'content:read'), siteId)
  }

  /** Primero la clave y después los parámetros: sin clave no se dice qué está mal escrito. */
  private async query<Query extends Pick<ListQuery, 'siteId'>>(
    request: FastifyRequest,
    reply: FastifyReply,
    query: object,
    valid: (query: unknown) => query is Query,
  ) {
    const caller = await this.guard.admit(request, reply, 'content:read')
    const asked: unknown = { ...query }
    if (!valid(asked)) throw new ApiFault('invalid_request', 400)
    return { asked, sites: this.guard.sites(caller, asked.siteId) }
  }
}

function idFrom(path: object): number {
  const asked: unknown = { ...path }
  if (!validId(asked)) throw new ApiFault('invalid_request', 400)
  return asked.id
}
