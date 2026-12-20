import { Module } from '@nestjs/common'
import type { ApiConfig } from '../../core/config.js'
import type { Telemetry } from '../../core/telemetry.js'
import type { Limits } from '../../core/limits.js'
import { API_CONFIG, LIMITS, TELEMETRY } from '../../core/tokens.js'
import { Upstream } from '../../core/upstream.js'
import { GooglePlacesClient } from './google.client.js'
import { ReviewsController } from './reviews.controller.js'
import { ReviewsPolicy } from './reviews.policy.js'
import { GOOGLE_CLIENT, ReviewsService, TRIPADVISOR_CLIENT } from './reviews.service.js'
import { TripadvisorClient } from './tripadvisor.client.js'

@Module({
  controllers: [ReviewsController],
  providers: [
    { provide: ReviewsPolicy, useFactory: (config: ApiConfig) => new ReviewsPolicy(config), inject: [API_CONFIG] },
    {
      provide: GOOGLE_CLIENT,
      // Cada fuente con su cortacircuitos: que una falle no apaga la otra.
      useFactory: ({ reviews }: ApiConfig, { observe }: Telemetry) =>
        reviews.google
          ? new GooglePlacesClient(
              reviews.google.key,
              new Upstream({ target: 'google-places', observe }),
              reviews.google.url,
            )
          : null,
      inject: [API_CONFIG, TELEMETRY],
    },
    {
      provide: TRIPADVISOR_CLIENT,
      useFactory: ({ reviews }: ApiConfig, { observe }: Telemetry) =>
        reviews.tripadvisor
          ? new TripadvisorClient(
              reviews.tripadvisor.key,
              new Upstream({ target: 'tripadvisor', observe }),
              reviews.tripadvisor.url,
            )
          : null,
      inject: [API_CONFIG, TELEMETRY],
    },
    {
      provide: ReviewsService,
      useFactory: (
        config: ApiConfig,
        google: GooglePlacesClient | null,
        tripadvisor: TripadvisorClient | null,
        limits: Limits,
      ) => new ReviewsService(config.reviews, google, tripadvisor, undefined, limits),
      inject: [API_CONFIG, GOOGLE_CLIENT, TRIPADVISOR_CLIENT, LIMITS],
    },
  ],
})
export class ReviewsModule {}
