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

/** Thin wrapper over the Nest API. Same origin, so no base URL and no CORS. */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);

  getPrices() {
    return this.http.get<PricesResponse>('/api/prices');
  }

  async getPublishableKey(): Promise<string> {
    const { publishableKey } = await firstValueFrom(
      this.http.get<{ publishableKey: string }>('/api/config'),
    );
    return publishableKey;
  }

  /** Sends only the plan's lookup key; the server picks the price. */
  async createCheckout(lookupKey: string): Promise<string> {
    const { clientSecret } = await firstValueFrom(
      this.http.post<{ clientSecret: string }>('/api/checkout', { lookupKey }),
    );
    return clientSecret;
  }
}
