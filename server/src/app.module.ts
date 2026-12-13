import { join } from 'node:path';
import { Module } from '@nestjs/common';
import { ServeStaticModule } from '@nestjs/serve-static';
import { AccountModule } from './account/account.module.js';
import { CheckoutModule } from './checkout/checkout.module.js';
import { HealthController } from './health/health.controller.js';
import { PricesModule } from './prices/prices.module.js';
import { SessionModule } from './session/session.module.js';
import { StripeModule } from './stripe/stripe.module.js';
import { WebhooksModule } from './webhooks/webhooks.module.js';

// Angular's production build, resolved from server/dist at runtime.
const clientDist = join(import.meta.dirname, '..', '..', 'client', 'dist', 'client', 'browser');

@Module({
  imports: [
    StripeModule,
    PricesModule,
    CheckoutModule,
    SessionModule,
    AccountModule,
    WebhooksModule,
    // One service: Nest serves the Angular app, except for API and webhook routes.
    ServeStaticModule.forRoot({
      rootPath: clientDist,
      exclude: ['/api/{*path}', '/webhooks/{*path}'],
    }),
  ],
  controllers: [HealthController],
})
export class AppModule {}
