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

/** The account page's view of the subscription. Mirrors AccountView on the server. */
export interface AccountView {
  planName: string;
  interval: 'month' | 'year';
  status: string;
  /** Smallest currency unit, before tax. */
  unitAmount: number;
  currency: string;
  /** Unix seconds. */
  trialEnd: number | null;
  currentPeriodEnd: number;
  cancelAt: number | null;
  annualOffer: { unitAmount: number; savingPercent: number } | null;
}

/** Stripe's preview of switching to annual. Mirrors AnnualPreview on the server. */
export interface AnnualPreview {
  amountDue: number;
  credit: number;
  tax: number;
  currency: string;
  annualAmount: number;
  renewsOn: number;
  previewedAt: number;
}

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

  /** GET /api/account: the subscription for the customer in the cookie (401/404 if none). */
  getAccount(): Promise<AccountView> {
    return firstValueFrom(this.http.get<AccountView>('/api/account'));
  }

  /** GET /api/account/preview-annual: what switching to annual would charge today. */
  previewAnnual(): Promise<AnnualPreview> {
    return firstValueFrom(this.http.get<AnnualPreview>('/api/account/preview-annual'));
  }

  /** POST /api/account/switch-annual: confirms the switch that was just previewed. */
  async switchToAnnual(previewedAt: number): Promise<void> {
    await firstValueFrom(this.http.post('/api/account/switch-annual', { previewedAt }));
  }

  /** POST /api/account/portal: a one-time URL for Stripe's customer portal. */
  async portalUrl(): Promise<string> {
    const { url } = await firstValueFrom(this.http.post<{ url: string }>('/api/account/portal', {}));
    return url;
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
