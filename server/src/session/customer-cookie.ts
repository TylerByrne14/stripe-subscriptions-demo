import type { CookieOptions } from 'express';
import { env } from '../config/env.js';

/** Holds the Stripe customer ID, signed with COOKIE_SECRET. The account page reads it in Step 7. */
export const CUSTOMER_COOKIE = 'sightline_customer';

/**
 * The cookie's settings: signed so it can't be forged, httpOnly so page scripts can't read it,
 * secure on https (Render), and kept for 30 days.
 */
export function customerCookieOptions(): CookieOptions {
  return {
    signed: true,
    httpOnly: true,
    sameSite: 'lax',
    secure: env.BASE_URL.startsWith('https://'),
    maxAge: 30 * 24 * 60 * 60 * 1000,
    path: '/',
  };
}
