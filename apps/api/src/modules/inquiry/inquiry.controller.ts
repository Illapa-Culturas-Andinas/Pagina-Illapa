import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common'
import type { FastifyRequest } from 'fastify'
import { assertAdmin, listQuery, recordId } from '../../core/admin.policy.js'
import type { ApiConfig } from '../../core/config.js'
import { ApiFault } from '../../core/fault.js'
import { submissionKey } from '../../core/submission.policy.js'
import { API_CONFIG } from '../../core/tokens.js'
import { validateInquiry } from './inquiry.contract.js'
import { InquiryService } from './inquiry.service.js'

export const inquiryPath = 'v1/inquiries'

@Controller(inquiryPath)
export class InquiryController {
  constructor(
    @Inject(API_CONFIG) private readonly config: ApiConfig,
    @Inject(InquiryService) private readonly inquiries: InquiryService,
  ) {}

  @Post()
  @HttpCode(202)
  async capture(@Body() body: unknown, @Req() request: FastifyRequest) {
    this.inquiries.assertOpen()
    if (!validateInquiry(body)) throw new ApiFault('invalid_request', 400)
    return this.inquiries.capture(body, submissionKey(request, body, this.config.sites))
  }

  /** Borrado desde el panel: consultas ya atendidas o de prueba. */
  @Delete(':id')
  @HttpCode(204)
  async remove(@Req() request: FastifyRequest, @Param('id') id: string) {
    assertAdmin(request, this.config.adminToken)
    this.inquiries.assertOpen()
    return this.inquiries.remove(recordId(id))
  }

  /** Lectura para el panel de administración. */
  @Get()
  async list(@Req() request: FastifyRequest, @Query('siteId') siteId?: string, @Query('limit') limit?: string) {
    assertAdmin(request, this.config.adminToken)
    this.inquiries.assertOpen()
    const query = listQuery({ siteId, limit }, 50)
    return this.inquiries.list(query.siteId, query.limit)
  }
}
