import { Module } from '@nestjs/common';
import { ProcessedEventsService } from './processed-events.service.js';
import { SubscriptionStatusStore } from './subscription-status.store.js';

/** In-memory state fed by webhooks. Exported so later steps (return, account) can read it. */
@Module({
  providers: [ProcessedEventsService, SubscriptionStatusStore],
  exports: [ProcessedEventsService, SubscriptionStatusStore],
})
export class EventsModule {}
