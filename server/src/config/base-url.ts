import { env } from './env.js';

/** BASE_URL without a trailing slash, so a value pasted with one still builds a clean URL. */
export function baseUrl(): string {
  return env.BASE_URL.replace(/\/+$/, '');
}
