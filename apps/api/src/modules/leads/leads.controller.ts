import { Body, Controller, Get, Inject, Post, Query, Req, Res } from '@nestjs/common'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { ApiFault } from '../../core/fault.js'
import { idempotencyKey } from '../../core/submission.policy.js'
import { KeyGuard } from '../keys/keys.guard.js'
import { validateLead, validateQuery, type LeadReceipt, type LeadsPage } from './leads.contract.js'
import { LeadsService } from './leads.service.js'

/** Leads para otros sistemas: el CRM los lee y una agencia envía los suyos. */
@Controller('v1/leads')
export class LeadsController {
  constructor(
    @Inject(KeyGuard) private readonly guard: KeyGuard,
    @Inject(LeadsService) private readonly leads: LeadsService,
  ) {}

  @Get()
  async list(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @Query() query: unknown,
  ): Promise<LeadsPage> {
    const caller = await this.guard.admit(request, reply, 'leads:read')
    const asked = { ...(query as object) }
    if (!validateQuery(asked)) throw new ApiFault('invalid_request', 400)
    const { after, limit, siteId } = asked
    const sites = this.guard.sites(caller, siteId)
    if (caller.test) return this.leads.sample(sites, after, limit)
    // Sin filtro ni límite de mercado se entregan todos, también los de un sitio que ya no recibe consultas.
    return this.leads.page({ after, limit, sites: siteId || caller.sites ? sites : null })
  }

  @Post()
  async create(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @Body() body: unknown,
  ): Promise<LeadReceipt> {
    const caller = await this.guard.admit(request, reply, 'leads:write')
    if (!validateLead(body)) throw new ApiFault('invalid_request', 400)
    const key = idempotencyKey(request)
    this.guard.sites(caller, body.siteId)
    return this.leads.register(body, key, caller)
  }
}
