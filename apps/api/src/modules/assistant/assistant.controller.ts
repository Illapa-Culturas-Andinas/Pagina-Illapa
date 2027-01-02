import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from '@nestjs/common'
import type { FastifyRequest } from 'fastify'
import type { ApiConfig } from '../../core/config.js'
import { ApiFault } from '../../core/fault.js'
import { assertPanel, recordId } from '../../core/panel.policy.js'
import { API_CONFIG } from '../../core/tokens.js'
import { validateMessage, validateSeo, validateSuggestion, type Caller } from './assistant.contract.js'
import { AssistantService } from './assistant.service.js'

/** Asistente de contenidos: para cualquier cuenta del panel, siempre en su propio nombre. */
@Controller('v1/assistant')
export class AssistantController {
  constructor(
    @Inject(API_CONFIG) private readonly config: ApiConfig,
    @Inject(AssistantService) private readonly assistant: AssistantService,
  ) {}

  /** Quien llama, con el permiso que el CMS emitió para que el asistente actúe en su nombre. */
  private caller(request: FastifyRequest): Caller {
    const claims = assertPanel(request, this.config)
    if (typeof claims.cms !== 'string' || !claims.cms) throw new ApiFault('forbidden', 403)
    return { userId: claims.sub, role: String(claims.role ?? ''), delegation: claims.cms }
  }

  @Get('status')
  async status(@Req() request: FastifyRequest) {
    assertPanel(request, this.config)
    return { enabled: this.assistant.enabled }
  }

  @Get('conversations')
  async list(@Req() request: FastifyRequest) {
    return this.assistant.list(this.caller(request))
  }

  @Post('conversations')
  @HttpCode(201)
  async create(@Req() request: FastifyRequest) {
    return this.assistant.create(this.caller(request))
  }

  @Get('conversations/:id/messages')
  async read(@Req() request: FastifyRequest, @Param('id') id: string) {
    return this.assistant.read(this.caller(request), recordId(id))
  }

  @Post('conversations/:id/messages')
  @HttpCode(200)
  async send(@Req() request: FastifyRequest, @Param('id') id: string, @Body() body: unknown) {
    const who = this.caller(request)
    recordId(id)
    if (!validateMessage(body)) throw new ApiFault('invalid_request', 400)
    return this.assistant.send(who, id, body)
  }

  @Post('suggestions')
  @HttpCode(200)
  async suggest(@Req() request: FastifyRequest, @Body() body: unknown) {
    const who = this.caller(request)
    if (!validateSuggestion(body)) throw new ApiFault('invalid_request', 400)
    return this.assistant.suggest(who, body)
  }

  @Post('seo')
  @HttpCode(200)
  async seo(@Req() request: FastifyRequest, @Body() body: unknown) {
    const who = this.caller(request)
    if (!validateSeo(body)) throw new ApiFault('invalid_request', 400)
    return this.assistant.seo(who, body)
  }
}
