import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

/** Placeholder so Stripe's redirect lands somewhere. Step 6 reads the session and shows its real state. */
@Component({
  selector: 'app-return',
  imports: [RouterLink],
  template: `
    <section class="return">
      <h1>Thanks for subscribing</h1>
      <p>We're confirming your payment with Stripe.</p>
      <a routerLink="/">Back to plans</a>
    </section>
  `,
  styles: `
    .return { max-width: 560px; margin: 0 auto; padding: 64px 20px; text-align: center; }
    p { color: var(--muted); }
    a { color: var(--accent); }
  `,
})
export class Return {
  /** From ?session_id=, filled in by Stripe. Unused until Step 6. */
  readonly session_id = input<string>();
}
