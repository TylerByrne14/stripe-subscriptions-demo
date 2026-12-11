/**
 * The single source of truth for what Sightline sells and how Checkout looks.
 * seed.ts writes this into Stripe; the API reads from it. Re-skinning or
 * re-pricing the demo means editing this file and re-running the seed.
 */

/**
 * Digital Audio Visual Works — streamed, subscription, conditional rights.
 * This exact code is what makes Chicago's local amusement tax apply; the
 * generic "Electronically Supplied Services" category returns $0 there.
 */
export const STREAMING_TAX_CODE = 'txcd_10402200';

export const CURRENCY = 'usd';

/**
 * Tax is added on top of the listed price. A price left `unspecified` makes
 * automatic tax fail, so this has to be set explicitly.
 */
export const TAX_BEHAVIOR = 'exclusive' as const;

/** Monthly plans only. Annual charges on day one, so the return page is real. */
export const TRIAL_PERIOD_DAYS = 7;

/**
 * The allow-list. The browser sends one of these keys and never a price ID or
 * an amount; the server looks the price up by lookup_key (rule 2).
 */
export const PLAN_LOOKUP_KEYS = [
  'basic_monthly',
  'basic_annual',
  'premium_monthly',
  'premium_annual',
] as const;

export type PlanLookupKey = (typeof PLAN_LOOKUP_KEYS)[number];

export function isPlanLookupKey(value: unknown): value is PlanLookupKey {
  return typeof value === 'string' && (PLAN_LOOKUP_KEYS as readonly string[]).includes(value);
}

export interface PlanPrice {
  lookupKey: PlanLookupKey;
  interval: 'month' | 'year';
  /** Smallest currency unit: 899 = $8.99. */
  unitAmount: number;
}

export interface PlanProduct {
  /** Fixed, readable product ID so the seed is idempotent. */
  id: string;
  name: string;
  description: string;
  prices: PlanPrice[];
}

export const CATALOG: readonly PlanProduct[] = [
  {
    id: 'sightline_basic',
    name: 'Sightline Basic',
    description: 'Thousands of films and series in HD, on two screens at once.',
    prices: [
      { lookupKey: 'basic_monthly', interval: 'month', unitAmount: 899 },
      { lookupKey: 'basic_annual', interval: 'year', unitAmount: 8999 },
    ],
  },
  {
    id: 'sightline_premium',
    name: 'Sightline Premium',
    description: 'Everything in Basic, in 4K HDR, on four screens, with offline downloads.',
    prices: [
      { lookupKey: 'premium_monthly', interval: 'month', unitAmount: 1599 },
      { lookupKey: 'premium_annual', interval: 'year', unitAmount: 15999 },
    ],
  },
];

/**
 * Per-session Checkout branding, passed as `branding_settings` when creating a
 * session. Not allowed when ui_mode is `elements`, so this only works because
 * Checkout is embedded. Colours are hex; border_style is pill | rectangular |
 * rounded; font_family must be one of Stripe's supported families.
 */
export const BRANDING = {
  background_color: '#0B0D10',
  button_color: '#00C2A8',
  border_style: 'rounded',
  font_family: 'inter',
  display_name: 'Sightline',
} as const;
