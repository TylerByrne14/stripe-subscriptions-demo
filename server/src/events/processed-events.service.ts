import { Injectable } from '@nestjs/common';

/** How many event IDs to remember. Stripe retries for up to 3 days; this demo sees far fewer. */
const MAX_REMEMBERED = 1000;

/**
 * Remembers which Stripe event IDs have been handled, so a retried or duplicated delivery is
 * acknowledged without running the handler twice (plan rule 4). In memory, so it resets on
 * redeploy; in production this would be a unique key in the database.
 */
@Injectable()
export class ProcessedEventsService {
  // A Set keeps insertion order, so the oldest ID is always first when trimming.
  private readonly ids = new Set<string>();

  /** True if this event ID was already handled. */
  has(eventId: string): boolean {
    return this.ids.has(eventId);
  }

  /** Remembers an event ID as handled, forgetting the oldest once the cap is reached. */
  add(eventId: string): void {
    this.ids.add(eventId);
    if (this.ids.size > MAX_REMEMBERED) {
      const oldest = this.ids.values().next().value;
      if (oldest) this.ids.delete(oldest);
    }
  }
}
