import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

export type PlanLookupKey = 'basic_monthly' | 'basic_annual' | 'premium_monthly' | 'premium_annual';

export interface PriceView {
  lookupKey: PlanLookupKey;
  productName: string;
  productDescription: string | null;
  /** Smallest currency unit: 899 = $8.99. */
  unitAmount: number;
  currency: string;
  interval: 'month' | 'year';
}

export interface PricesResponse {
  trialPeriodDays: number;
  prices: PriceView[];
}

/** What the return page shows for a Checkout Session. Mirrors SessionView on the server. */
export type SessionView =
  | {
      state: 'trialing';
      planName: string;
      /** Unix seconds. */
      firstChargeDate: number;
      /** Smallest currency unit, tax included. */
      firstChargeAmount: number;
      currency: string;
    }
  | {
      state: 'active';
      planName: string;
      amountPaid: number;
      taxPaid: number;
      currency: string;
      nextBillingDate: number;
    }
  | { state: 'confirming' | 'processing'; planName: string }
  | { state: 'open'; planName: string; lookupKey: PlanLookupKey | null }
  | { state: 'not_found' };

/** Thin wrapper over the Nest API. Same origin, so no base URL and no CORS. */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);

  /** GET /api/prices: the plan prices and trial length for the pricing page. */
  getPrices() {
    return this.http.get<PricesResponse>('/api/prices');
  }

  /** GET /api/config: the Stripe publishable key, which Stripe.js needs to load. */
  async getPublishableKey(): Promise<string> {
    const { publishableKey } = await firstValueFrom(
      this.http.get<{ publishableKey: string }>('/api/config'),
    );
    return publishableKey;
  }

  /** GET /api/session: what the return page should show for this Checkout Session. */
  getSession(sessionId: string): Promise<SessionView> {
    return firstValueFrom(
      this.http.get<SessionView>('/api/session', { params: { id: sessionId } }),
    );
  }

  /**
   * POST /api/checkout: starts a Checkout Session and returns its client secret. Sends only
   * the plan's lookup key; the server picks the price.
   */
  async createCheckout(lookupKey: string): Promise<string> {
    const { clientSecret } = await firstValueFrom(
      this.http.post<{ clientSecret: string }>('/api/checkout', { lookupKey }),
    );
    return clientSecret;
  }
}
