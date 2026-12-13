import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, OnDestroy, OnInit, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService, type SessionView } from '../../services/api.service';

/** How often to ask again while waiting for Stripe's webhook. */
const POLL_MS = 2000;
/** After this many tries (about 20 seconds), stop and tell the customer to refresh. */
const MAX_POLLS = 10;

/**
 * Where Stripe sends the customer after Checkout. Shows what Stripe has actually confirmed:
 * the server only reports "trialing" or "active" once a verified webhook has said so, and
 * until then this page shows "Confirming…" and asks again.
 */
@Component({
  selector: 'app-return',
  imports: [RouterLink, CurrencyPipe, DatePipe],
  templateUrl: './return.html',
  styleUrl: './return.scss',
})
export class Return implements OnInit, OnDestroy {
  private readonly api = inject(ApiService);

  /** From ?session_id=, filled in by Stripe in the return URL. */
  readonly session_id = input<string>();

  /** The server's answer. 'loading' before the first one; 'slow' once polling gives up. */
  protected readonly view = signal<SessionView | { state: 'loading' | 'slow' }>({
    state: 'loading',
  });

  private polls = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private destroyed = false;

  /** Starts loading the session, or shows "not found" if the URL has no session ID. */
  ngOnInit(): void {
    const id = this.session_id();
    if (!id) {
      this.view.set({ state: 'not_found' });
      return;
    }
    void this.load(id);
  }

  /** Stops polling when the customer leaves the page. */
  ngOnDestroy(): void {
    this.destroyed = true;
    clearTimeout(this.timer);
  }

  /** Reloads the page's data from the start, for the "Check again" button. */
  protected retry(): void {
    const id = this.session_id();
    if (!id) return;
    this.polls = 0;
    this.view.set({ state: 'loading' });
    void this.load(id);
  }

  /** Converts Stripe's smallest currency unit to a decimal for the currency pipe: 981 → 9.81. */
  protected money(amount: number): number {
    return amount / 100;
  }

  /** Converts Stripe's Unix seconds to milliseconds for the date pipe. */
  protected date(seconds: number): number {
    return seconds * 1000;
  }

  /** Asks the server for the session's state, and asks again while it's still confirming. */
  private async load(id: string): Promise<void> {
    let view: SessionView;
    try {
      view = await this.api.getSession(id);
    } catch {
      // A malformed ID is a 400 from the server; treat any failure as "can't find it".
      view = { state: 'not_found' };
    }
    if (this.destroyed) return;

    if (view.state === 'confirming') {
      this.polls += 1;
      if (this.polls >= MAX_POLLS) {
        this.view.set({ state: 'slow' });
        return;
      }
      this.timer = setTimeout(() => void this.load(id), POLL_MS);
    }
    this.view.set(view);
  }
}
