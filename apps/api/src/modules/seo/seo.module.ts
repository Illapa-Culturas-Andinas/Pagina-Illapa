import { Module } from '@nestjs/common'
import type { ApiConfig } from '../../core/config.js'
import type { Telemetry } from '../../core/telemetry.js'
import { API_CONFIG, TELEMETRY } from '../../core/tokens.js'
import { Upstream } from '../../core/upstream.js'
import { Clarity } from './clarity.client.js'
import { Analytics, GoogleAccess, SearchConsole } from './google.client.js'
import { PageSpeed } from './pagespeed.client.js'
import { SeoController } from './seo.controller.js'
import { SeoService, type SeoTools } from './seo.service.js'

function tools({ seo }: ApiConfig, { observe }: Telemetry): SeoTools {
  const google = (target: string) => new Upstream({ target, observe, timeoutMs: 15_000, attempts: 2 })
  const access = seo.google && new GoogleAccess(seo.google, google('google-auth'))
  return {
    search: access && new SearchConsole(access, google('search-console')),
    analytics: access && new Analytics(access, google('analytics')),
    clarity: new Map(
      [...seo.clarity].map(([site, token]) => [
        site,
        // Un solo intento: cada uno cuenta en su tope diario.
        new Clarity(token, new Upstream({ target: 'clarity', observe, timeoutMs: 15_000, attempts: 1 })),
      ]),
    ),
    speed: seo.pageSpeedKey
      ? new PageSpeed(seo.pageSpeedKey, new Upstream({ target: 'pagespeed', observe, timeoutMs: 90_000, attempts: 1 }))
      : undefined,
  }
}

@Module({
  controllers: [SeoController],
  providers: [
    {
      provide: SeoService,
      useFactory: (config: ApiConfig, telemetry: Telemetry) => new SeoService(tools(config, telemetry)),
      inject: [API_CONFIG, TELEMETRY],
    },
  ],
})
export class SeoModule {}
