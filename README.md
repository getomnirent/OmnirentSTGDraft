# Omnirent — MVP (staging build)

Egypt-localized vacation rental channel manager. This repository is the **staging
validation** build defined by [MVP.md](MVP.md) and [channex-integration.md](channex-integration.md):
prove the Channex ↔ Booking.com/Airbnb loop end-to-end with 3 design partners. **No
payments, no gating, no billing** — those are deliberately out of scope.

Where the two specs conflict, `channex-integration.md` wins.

## Stack

Next.js 14 (App Router) · TypeScript · Tailwind + shadcn tokens · next-intl (EN + AR RTL)
· Supabase Postgres (RLS on) + Supabase Auth · Resend · Channex WhiteLabel API (staging).

## Setup

```bash
cp .env.example .env.local     # fill in Supabase, Channex staging, Resend, CRON_SECRET
npm install
npx supabase db push           # apply migrations in supabase/migrations
npm run dev
```

Seed a founder: create a Supabase auth user, then set `profiles.is_admin = true` for that
user (the Admin Console is the only way to onboard partners — there is no self-serve signup).

```bash
npm test            # unit tests (FX, overlap/locking, state machine) — §14
npm run typecheck   # tsc --noEmit
```

## Module map

| Module (spec) | Code |
|---|---|
| 1 · Auth & onboarding (ops-gated) | `api/leads`, `api/admin/leads/*`, `api/admin/users/*/reset-password`, `auth/login`, `auth/set-password` |
| 2 · Listings | `api/listings`, `api/listings/[id]`, `lib/domain/listing-state.ts`, `(app)/listings` |
| 3 · Channel connection | `lib/domain/connection.ts`, `lib/channex/provision.ts`, `api/listings/[id]/connect\|disconnect` |
| 4 · Calendar + rates/availability | `api/calendar`, `lib/channex/{ari,derive,sync,outbox-worker}.ts`, `(app)/calendar` |
| 5 · Reservations | `api/reservations/*`, `lib/channex/{revisions,ingest}.ts`, `(app)/reservations` |
| 6 · Admin Console | `api/admin/*`, `(app)/admin` |
| 7 · Localization | `messages/{en,ar}.json`, `i18n/*`, RTL via `<html dir>` |
| Emails (§13) | `lib/email.ts` (set-password, password-reset, sync-error only) |

## Channex integration — the load-bearing rules

- **Outbox is the ONLY path to Channex ARI** (`ari_outbox` → `cron/ari-worker`). No direct
  calls from save handlers, no per-date loops, no timer-based full syncs — those fail
  certification (`channex-integration.md` §4/§6). Calendar edits write an outbox row in the
  same transaction (`0005_calendar_ops.sql`); the worker batches **one restrictions + one
  availability call per property**.
- **Bookings ingested via feed + ack** (`GET /booking_revisions/feed` → dedupe by revision
  id → upsert by `unique_id` → `POST .../ack` after commit). Never `GET /bookings`. Webhook
  is a trigger only; a 3-minute safety-net poll backs it up (`cron/revisions-poll`).
- **Availability derivation** (`availability = 0` if reservation/block covers, else `1`).
  Cancellations must push dates back open — Channex won't (`allow_availability_autoupdate_on_cancellation:false`).
- **1:1:1 mapping** — one Listing = one Property + Room Type + Rate Plan, inventory 1,
  `property_type: apartment` always, currency per-listing (GBP for staging).
- **200-with-warnings = failure** — warnings mean rejected values → listing → `sync_error`.

## Cron

`vercel.json` schedules `cron/ari-worker` (every minute) and `cron/revisions-poll` (every 3
min). Both require `Authorization: Bearer $CRON_SECRET`.

## Engineering rules honored (MVP.md §3)

Idempotent revision handling · Postgres row-lock + exclusion constraint on reservations ·
explicit listing state enum · UTC + `Africa/Cairo` business date · soft deletes + audit log
from migration 0001 · RLS on every table (service role for admin/workers, never weakened
policies) · §11 forward-compatible fields created but never read.

## Open items flagged for the founders (not assumed)

These are left as clearly-marked seams rather than invented (MVP.md §7 / §16):

1. **Per-channel mapping ceremony** (`connection.ts::mapChannel`) — create channel → map
   room type **and** rate plan → activate. Endpoints come from the Booking.com/Airbnb
   mapping guides (`channex-integration.md` §3/§8), not yet supplied. Provisioning, ARI, and
   full sync (all documented) are fully implemented; only the channel-mapping call is stubbed.
2. **Connection-time backfill source** (`connection.ts::backfillExistingBookings`) — §7.3
   says import existing future reservations from the channel, but §5 forbids ingesting from
   `GET /bookings`. The correct source (one-time bookings list vs. revisions replay) needs
   confirmation before implementing.
3. **CBE FX source** (`fx.ts`) — no official free CBE rate API; currently falls back to
   exchangerate.host and records `source` on each capture so a later CBE wiring is transparent.
4. **Design tokens** — shadcn defaults until the getomnirent.com design-system doc arrives.
