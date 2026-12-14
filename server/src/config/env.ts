import { resolve } from 'node:path';
import { config as loadEnvFile } from 'dotenv';
import { z } from 'zod';

// Load .env from the repo root. Resolved twice so it works whether the process
// starts at the repo root (`npm start`) or inside server/ (`npm run start:dev`).
loadEnvFile({
  path: [resolve(process.cwd(), '.env'), resolve(process.cwd(), '..', '.env')],
  quiet: true,
});

const schema = z.object({
  STRIPE_SECRET_KEY: z.string().min(1, 'required'),
  STRIPE_PUBLISHABLE_KEY: z.string().min(1, 'required'),
  // Empty until set: locally from `npm run listen`, in production from the Dashboard
  // webhook endpoint. The webhook route refuses to verify anything while it is blank.
  STRIPE_WEBHOOK_SECRET: z.string().default(''),
  BASE_URL: z.url('must be a full URL, e.g. http://localhost:3000'),
  COOKIE_SECRET: z.string().min(16, 'use at least 16 characters (openssl rand -hex 32)'),
  PORT: z.coerce.number().int().positive().default(3000),
});

/**
 * Reads process.env, validates it against the schema and refuses live keys. Throws with a
 * readable list of problems, so a bad .env stops the server at startup.
 */
function load() {
  const parsed = schema.safeParse(process.env);

  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(
      `Invalid environment:\n${issues}\n\nCopy .env.example to .env and fill it in.`,
    );
  }

  const env = parsed.data;

  // Non-negotiable rule 5: this demo is sandbox-only. Refusing here, at import
  // time, means the process cannot boot against a live account by accident.
  if (env.STRIPE_SECRET_KEY.startsWith('sk_live_') || env.STRIPE_SECRET_KEY.startsWith('rk_live_')) {
    throw new Error(
      'Refusing to start: STRIPE_SECRET_KEY is a live key. This demo is sandbox-only — use an sk_test_ key.',
    );
  }
  if (env.STRIPE_PUBLISHABLE_KEY.startsWith('pk_live_')) {
    throw new Error(
      'Refusing to start: STRIPE_PUBLISHABLE_KEY is a live key. This demo is sandbox-only — use a pk_test_ key.',
    );
  }
  if (!/^(sk|rk)_test_/.test(env.STRIPE_SECRET_KEY)) {
    throw new Error(
      'STRIPE_SECRET_KEY does not look like a sandbox secret key (expected sk_test_ or rk_test_).',
    );
  }

  return env;
}

export const env = load();
export type Env = typeof env;
