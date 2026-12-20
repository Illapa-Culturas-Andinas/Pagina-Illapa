import { Module } from '@nestjs/common'
import type { ApiConfig } from '../../core/config.js'
import { API_CONFIG } from '../../core/tokens.js'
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
      useFactory: ({ reviews }: ApiConfig) =>
        reviews.google ? new GooglePlacesClient(reviews.google.key, new Upstream(), reviews.google.url) : null,
      inject: [API_CONFIG],
    },
    {
      provide: TRIPADVISOR_CLIENT,
      useFactory: ({ reviews }: ApiConfig) =>
        reviews.tripadvisor
          ? new TripadvisorClient(reviews.tripadvisor.key, new Upstream(), reviews.tripadvisor.url)
          : null,
      inject: [API_CONFIG],
    },
    {
      provide: ReviewsService,
      useFactory: (config: ApiConfig, google: GooglePlacesClient | null, tripadvisor: TripadvisorClient | null) =>
        new ReviewsService(config.reviews, google, tripadvisor),
      inject: [API_CONFIG, GOOGLE_CLIENT, TRIPADVISOR_CLIENT],
    },
  ],
})
export class ReviewsModule {}
