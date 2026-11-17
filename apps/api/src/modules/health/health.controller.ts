import { Controller, Get } from '@nestjs/common'

@Controller('v1/health')
export class HealthController {
  @Get()
  check(): { status: 'ok'; service: 'illapa-api' } {
    return { status: 'ok', service: 'illapa-api' }
  }
}
