import {
  Component,
  ElementRef,
  OnDestroy,
  afterNextRender,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { loadStripe, type StripeEmbeddedCheckout } from '@stripe/stripe-js';
import { ApiService } from '../../services/api.service';

/** After the iframe's load event, give Stripe a moment to paint before revealing it. */
const PAINT_DELAY_MS = 400;
/** Never leave the loader up forever: reveal whatever is there after this long. */
const MAX_WAIT_MS = 8000;

/**
 * Mounts Stripe's embedded Checkout. Stripe renders the form in an iframe, so card
 * details go straight to Stripe and never touch this app.
 *
 * A loader covers the slot until Checkout has actually rendered, then cross-fades to it,
 * so the customer never sees the iframe popping in and growing.
 */
@Component({
  selector: 'app-checkout',
  imports: [RouterLink],
  templateUrl: './checkout.html',
  styleUrl: './checkout.scss',
})
export class Checkout implements OnDestroy {
  private readonly api = inject(ApiService);

  /** From the route, /checkout/:lookupKey. The server validates it against the allow-list. */
  readonly lookupKey = input.required<string>();

  private readonly container = viewChild.required<ElementRef<HTMLElement>>('container');
  private checkout: StripeEmbeddedCheckout | null = null;
  private destroyed = false;
  private timers: ReturnType<typeof setTimeout>[] = [];

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');

  /** Schedules mounting Checkout for once the component has rendered. */
  constructor() {
    // Browser-only and after the container exists in the DOM.
    afterNextRender(() => void this.mount());
  }

  /**
   * Loads Stripe.js, creates embedded Checkout for this plan and mounts it in the container.
   * Starts both reveal signals and shows the error state if anything fails.
   */
  private async mount(): Promise<void> {
    try {
      // loadStripe fetches Stripe.js from js.stripe.com, as PCI rules require; it's never bundled.
      const stripe = await loadStripe(await this.api.getPublishableKey());
      if (!stripe) throw new Error('Stripe.js failed to load');

      const checkout = await stripe.createEmbeddedCheckoutPage({
        fetchClientSecret: () => this.api.createCheckout(this.lookupKey()),
        // Best signal that the form is on screen. Embedded Checkout analytics is in private
        // preview, so this may never fire here; the iframe fallback below covers that.
        onAnalyticsEvent: (event) => {
          if (event.eventType === 'checkoutRendered') this.reveal();
        },
      });

      // The user may have navigated away while this was loading.
      if (this.destroyed) {
        checkout.destroy();
        return;
      }
      this.checkout = checkout;
      checkout.mount(this.container().nativeElement);
      this.revealWhenIframeLoads();
      this.timers.push(setTimeout(() => this.reveal(), MAX_WAIT_MS));
    } catch (error) {
      console.error('Could not start Checkout', error);
      if (!this.destroyed) this.state.set('error');
    }
  }

  /** Fallback signal: the iframe's own load event, plus a short pause for Stripe to paint. */
  private revealWhenIframeLoads(): void {
    const iframe = this.container().nativeElement.querySelector('iframe');
    if (!iframe) return; // The max-wait timer still reveals it.
    iframe.addEventListener(
      'load',
      () => this.timers.push(setTimeout(() => this.reveal(), PAINT_DELAY_MS)),
      { once: true },
    );
  }

  /** Swaps the loader for Checkout. Called by whichever signal arrives first; later calls do nothing. */
  private reveal(): void {
    if (!this.destroyed && this.state() === 'loading') this.state.set('ready');
  }


  /** Cleans up when leaving the page: stops the timers and removes Checkout. */
  ngOnDestroy(): void {
    // Only one embedded Checkout may exist per page, so tear it down when leaving the route.
    this.destroyed = true;
    this.timers.forEach(clearTimeout);
    this.checkout?.destroy();
  }
}
