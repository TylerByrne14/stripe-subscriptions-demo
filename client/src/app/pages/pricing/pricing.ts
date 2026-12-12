import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { catchError, of } from 'rxjs';
import { ApiService, type PriceView } from '../../services/api.service';

type Interval = 'month' | 'year';

interface PlanOption {
  /** Stable across intervals, so the selection survives flipping the toggle. */
  productName: string;
  /** "Basic" or "Premium": the header already says Sightline. */
  name: string;
  description: string | null;
  price: PriceView;
}

@Component({
  selector: 'app-pricing',
  imports: [CurrencyPipe],
  templateUrl: './pricing.html',
  styleUrl: './pricing.scss',
})
export class Pricing {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);

  /** Monthly or annual, from the toggle. */
  protected readonly interval = signal<Interval>('month');

  /** Which product's radio is picked. null means "the first one", i.e. Basic by default. */
  private readonly pickedProduct = signal<string | null>(null);

  // undefined while loading, null if the API failed.
  protected readonly data = toSignal(this.api.getPrices().pipe(catchError(() => of(null))));

  protected readonly trialDays = computed(() => this.data()?.trialPeriodDays ?? 0);

  /** The plans for the current interval, one per product, in catalogue order. */
  protected readonly options = computed<PlanOption[]>(() =>
    (this.data()?.prices ?? [])
      .filter((price) => price.interval === this.interval())
      .map((price) => ({
        productName: price.productName,
        name: price.productName.replace(/^Sightline\s+/, ''),
        description: price.productDescription,
        price,
      })),
  );

  /** The selected plan: the picked product at the current interval. */
  protected readonly selected = computed(() => {
    const options = this.options();
    return options.find((o) => o.productName === this.pickedProduct()) ?? options[0];
  });

  /**
   * Best whole-percent saving of annual over 12 monthly payments, for the toggle's badge.
   * Worked out from the real Stripe prices, so it can't drift from what's charged.
   */
  protected readonly annualSaving = computed(() => {
    const prices = this.data()?.prices ?? [];
    const savings = prices
      .filter((p) => p.interval === 'year')
      .map((annual) => {
        const monthly = prices.find(
          (p) => p.productName === annual.productName && p.interval === 'month',
        );
        return monthly ? 1 - annual.unitAmount / (monthly.unitAmount * 12) : 0;
      });
    return Math.round(Math.max(0, ...savings) * 100);
  });

  /** Selects a plan's radio. Stored by product, so the choice survives flipping the toggle. */
  protected pick(option: PlanOption): void {
    this.pickedProduct.set(option.productName);
  }

  /** Goes to embedded Checkout with only the lookup key; the server picks the price. */
  protected continue(): void {
    const option = this.selected();
    if (option) void this.router.navigate(['/checkout', option.price.lookupKey]);
  }
}
