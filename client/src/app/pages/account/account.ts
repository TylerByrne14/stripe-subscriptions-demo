import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService, type AccountView, type AnnualPreview } from '../../services/api.service';

/** The page as a whole: loading, no subscription on this browser, a load error, or loaded. */
type PageState =
  | { kind: 'loading' }
  | { kind: 'none' }
  | { kind: 'error' }
  | { kind: 'loaded'; account: AccountView };

/** The switch-to-annual panel, from the button through to the result. */
type SwitchState =
  | { kind: 'idle' }
  | { kind: 'previewing' }
  | { kind: 'preview'; preview: AnnualPreview }
  | { kind: 'switching'; preview: AnnualPreview }
  | { kind: 'done' };

/**
 * The subscriber's account: current plan and dates, switching monthly to annual with Stripe's
 * exact preview first, and a link to the customer portal for cards, cancelling and invoices.
 * Which customer this is comes from the signed cookie; the page never sends an ID.
 */
@Component({
  selector: 'app-account',
  imports: [RouterLink, CurrencyPipe, DatePipe],
  templateUrl: './account.html',
  styleUrl: './account.scss',
  host: { '(window:pageshow)': 'onPageShow($event)' },
})
export class Account implements OnInit {
  private readonly api = inject(ApiService);

  protected readonly page = signal<PageState>({ kind: 'loading' });
  protected readonly switching = signal<SwitchState>({ kind: 'idle' });
  /** A message from the server (e.g. a declined card) to show above the actions. */
  protected readonly error = signal<string | null>(null);
  protected readonly openingPortal = signal(false);

  /** Loads the subscription when the page opens. */
  ngOnInit(): void {
    void this.load();
  }

  /**
   * Runs when the browser shows the page. On Back from the portal the browser may restore
   * this page from its back/forward cache, frozen mid-"Opening…" and with old data, so reset
   * the button and reload the subscription.
   */
  protected onPageShow(event: PageTransitionEvent): void {
    if (!event.persisted) return;
    this.openingPortal.set(false);
    void this.load();
  }

  /** Asks Stripe, through the server, what switching to annual would cost right now. */
  protected async preview(): Promise<void> {
    this.error.set(null);
    this.switching.set({ kind: 'previewing' });
    try {
      this.switching.set({ kind: 'preview', preview: await this.api.previewAnnual() });
    } catch (error) {
      this.fail(error);
    }
  }

  /** Confirms the previewed switch, then reloads the account to show the annual plan. */
  protected async confirm(preview: AnnualPreview): Promise<void> {
    this.error.set(null);
    this.switching.set({ kind: 'switching', preview });
    try {
      await this.api.switchToAnnual(preview.previewedAt);
      this.switching.set({ kind: 'done' });
      await this.load();
    } catch (error) {
      this.fail(error);
    }
  }

  /** Closes the preview without changing anything. */
  protected cancelSwitch(): void {
    this.switching.set({ kind: 'idle' });
  }

  /** Sends the customer to Stripe's customer portal; it links back here when they're done. */
  protected async openPortal(): Promise<void> {
    this.error.set(null);
    this.openingPortal.set(true);
    try {
      window.location.href = await this.api.portalUrl();
    } catch (error) {
      this.openingPortal.set(false);
      this.fail(error);
    }
  }

  /** Converts Stripe's smallest currency unit to a decimal for the currency pipe: 899 → 8.99. */
  protected money(amount: number): number {
    return amount / 100;
  }

  /** Converts Stripe's Unix seconds to milliseconds for the date pipe. */
  protected date(seconds: number): number {
    return seconds * 1000;
  }

  /** Fetches the subscription; 401 or 404 means there's none on this browser. */
  private async load(): Promise<void> {
    try {
      this.page.set({ kind: 'loaded', account: await this.api.getAccount() });
    } catch (error) {
      const none = error instanceof HttpErrorResponse && [401, 404].includes(error.status);
      this.page.set({ kind: none ? 'none' : 'error' });
    }
  }

  /** Shows the server's message (or a generic one) and closes the switch panel. */
  private fail(error: unknown): void {
    const message =
      error instanceof HttpErrorResponse && typeof error.error?.message === 'string'
        ? error.error.message
        : 'Something went wrong. Please try again.';
    this.error.set(message);
    this.switching.set({ kind: 'idle' });
  }
}
