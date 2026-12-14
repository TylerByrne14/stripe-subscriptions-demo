# Sightline

A Stripe subscriptions demo: Angular 22 client, NestJS 12 server, Nest serves the
client build. One service, one URL.

**Read `docs/plan.md` first** — decisions, architecture, Stripe rules and build steps.

## Working rules
- Claude plans and interviews the developer; the developer makes the decisions. Claude
  then writes the code, and the developer reviews it.
- Plan before code. For each build step, say what will change and why, then wait for OK.
- **Claude never commits and never pushes.** The developer writes every commit by hand.
  Claude leaves changes in the working tree and reports exactly what changed, so the
  developer can stage and commit it. Claude may suggest commit groupings, nothing more.
- The developer uses one feature branch per build step (e.g. `feature/seed-config`),
  merged to main by PR; housekeeping goes straight to main as small commits.
- Keep answers short and precise: say what matters, with no filler or noise.

## Stripe
- Check every Stripe parameter, enum and event name with the Stripe MCP docs search
  before using it. Never from memory — names change between API versions.
- Follow the "Non-negotiable Stripe rules" in `docs/plan.md`.
- Stripe logic (checkout, webhooks, switch-to-annual) follows the working rules above:
  check the plan, the code and the Stripe and Nest docs first, interview, then draft and
  explain.
- Sandbox only. The server refuses to start with an `sk_live_` key.

## NestJS
- This app's Nest is likely newer than what you know. https://docs.nestjs.com/llms.txt
  indexes the docs, one markdown page per chapter.
- Nest has first-party packages worth checking before adding a library or hand-rolling:
  `@nestjs/config` (configuration), `@nestjs/webhooks` (receiving webhooks),
  `@nestjs/idempotency` (idempotency keys). The plan writes the Stripe webhook
  verification by hand, so treat these as reference, not a requirement.
- Validation works with Zod or any Standard Schema library via
  `StandardSchemaValidationPipe` and `@Body({ schema })` — no classes or decorators needed.

## Secrets and local files
- Never put secrets in code or commits. The developer fills `.env` from `.env.example`.
- Only `docs/plan.md` is committed from `docs/`. The other files there are local-only
  context; never reference them in any committed file.

## Environment
- Node 24 / npm 11 (`.nvmrc`).
