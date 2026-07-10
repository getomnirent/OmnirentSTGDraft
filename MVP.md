# Omnirent MVP — Build Specification

**Purpose of this build:** Staging validation. Prove the Channex ↔ Booking.com/Airbnb loop works end-to-end with 3 design partners. This is NOT the production/commercial build. All monetization, gating, and billing is deliberately excluded.

**Audience of this file:** Claude Code. This is the source of truth for the MVP scope. If something is not in this file, it is out of scope — do not add it. If something in this file is ambiguous, stop and ask; do not assume.

---

## 1. Product Context (read once, then build)

- Omnirent is an Egypt-localized vacation rental channel manager for property managers with 5–50 short-term rental units.
- MVP users: 3 design partners, onboarded manually by the founders. No cold signups. No payments of any kind.
- Channel connectivity is via **Channex WhiteLabel** (REST/JSON + webhooks, single API key for all properties). Channex **staging** environment is used throughout this build. Note: Channex staging requires **GBP** currency for test properties — currency must be a per-listing setting, never hardcoded.
- Core data model decision (locked): **flat Listing entity**. One Listing = one Channex Property = one room type = one rate plan = inventory of exactly 1. There is NO property/unit hierarchy anywhere in the schema.

## 2. Stack (locked)

| Layer | Choice |
|---|---|
| Frontend | Next.js + TypeScript + Tailwind + shadcn/ui |
| i18n/RTL | next-intl + Tailwind RTL utilities |
| Backend | Next.js API routes |
| Database | Supabase Postgres, row-level security on |
| Auth | Supabase Auth |
| Hosting | Vercel + Supabase |
| Channels | Channex WhiteLabel API (staging) |
| Email | Resend (outbound transactional only) |
| Monitoring | Sentry |
| Analytics | PostHog |

Design system: Outfit font, Lucide icons, tokens extracted from getomnirent.com (separate design-system doc; ask if not provided).

## 3. Engineering Rules (apply everywhere)

1. **Idempotent webhook handlers.** Every Channex event carries an external id — exactly-once processing, always.
2. **Inventory locking.** Postgres row-locks on reservation creation. Two reservations must never overlap on the same listing and date range.
3. **Explicit sync state.** Every listing has a connection state (see §6.3). No implicit states.
4. **UTC + business date.** Timestamps in UTC; hotel-local business date stored separately. Timezone fixed `Africa/Cairo`.
5. **Soft deletes + audit log.** Never hard-delete. Audit log on every write, from the first migration.
6. **RLS everywhere.** Org-scoped access on every table. Admin (founder) role bypasses via service role, never via weakened policies.

## 4. What Is Explicitly OUT of This Build

Do not build any of these, even partially, even as stubs, unless a nullable field is listed in §11:

- Payments of any kind: Paymob, Stripe, payment links, subscription billing, plans, trials, dunning
- Pay-to-integrate gate, integration slots, slot accounting, reconciliation job
- Invoicing (all modes), reporting/exports, revenue dashboard
- WhatsApp anything; email inbox; guest CRM/profiles/loyalty
- ETA/Gedia integration
- Self-serve password reset (admin-only reset in MVP)
- OTA write-back of cancellations or modifications (see §8.4)
- Native mobile apps; broker marketplace; multi-OTA beyond Booking.com + Airbnb
- Amenities on listings (cut decision — do not re-add)

## 5. Module 1 — Auth & Onboarding (ops-gated)

There is NO open self-serve registration. Flow:

1. Public signup form (marketing site or in-app page): name, email, phone, company name, approximate unit count. Submitting creates a **Lead** record. No password set, no account created.
2. Lead appears in the Admin Console lead list.
3. Founder reviews and clicks **Activate**: creates the Organization + Owner user, triggers a **set-password email** (Supabase invite flow) via Resend. Target SLA 24h (informational, not enforced in code).
4. User sets password from the email link, lands signed-in in the app.
5. Post-signup: session-continuation (user is signed in immediately after setting password — no re-login).
6. Onboarding checklist shown on first login, three steps: **profile → listings → connect channels**. Checklist is dismissible, state persisted.

Roles: `owner`, `team_member` per org. Team member cannot invite/remove users. Max 5 users per org (soft limit, enforced in app logic). Founders authenticate as a separate `admin` role with access to the Admin Console only.

Password reset: **admin-only.** A founder resets a user's password from the Admin Console (triggers a new set-password email). No self-serve "forgot password" UI in MVP.

Edge cases: duplicate lead email (dedupe, surface in admin); activation email not received (admin can resend); lead rejected (soft-delete with reason).

## 6. Module 2 — Listings

Free and unlimited. No quota, no gate on creation.

### 6.1 Dataset — Channex-aligned minimum

Fields are aligned to what Channex requires to create a Property + Room Type + Rate Plan, plus photos. Do NOT replicate the full Booking.com/Airbnb dataset.

- Title (internal + guest-facing)
- Address: street, city, country, lat/long (map-pin picker acceptable)
- Currency (per listing; default EGP; must support GBP for staging)
- Property type (Channex enum)
- Occupancy: max adults, max children, beds summary
- Default nightly rate (required — connection prerequisite, see Module 4)
- Check-in / check-out times
- House rules (free text)
- Photos: up to 10, ordered, one cover (Supabase storage)
- Description (guest-facing free text)

**When we receive the Channex API documentation, reconcile this field list against their actual property/room/rate creation payloads and adjust. Flag any mismatch rather than silently adding fields.**

### 6.2 Behavior

- Create/edit/archive (soft delete). Archiving a connected listing requires disconnecting first.
- At the END of listing creation, ask: **"Do you have existing bookings on this listing?"** Store the boolean. This drives connection-time backfill (§7.3). Do not run any backfill at creation time.

### 6.3 Listing connection state (single enum, one source of truth)

`draft → ready → connecting → connected → sync_error → disconnected`

- `ready` requires: required fields complete + default rate set.
- Transitions only via the connection flow (Module 3) or webhook events. Log every transition to the audit log.

## 7. Module 3 — Channel Connection

**BLOCKED ON INPUT:** Channex API documentation will be provided. Build the domain model and UI shell first; implement the API client against their docs when supplied. Do not invent Channex endpoints.

### 7.1 Flow

1. From a `ready` listing: **Connect** → choose channel (Booking.com and/or Airbnb).
2. Omnirent creates/updates the Channex Property + Room Type + Rate Plan for this listing (1:1:1 mapping), then initiates the channel connection per Channex's documented flow.
3. State → `connecting`. Surface Channex-reported status; state → `connected` on success, `sync_error` on failure with the raw error stored and shown.
4. Known conflict to handle explicitly: **"Channel Already Exists"** — the listing is already mapped on the OTA side. Surface it with guidance; resolution steps per the staging runbook (separate doc).

### 7.2 No gate

There is no paywall, no slot check, no override flag in this build. Any `ready` listing can connect. (The gate exists in the production build — leave the connection flow architecturally clean so a pre-connection check can be inserted later at exactly one choke point. One function, one call site.)

### 7.3 Connection-time backfill

If the listing was flagged "has existing bookings": after reaching `connected`, pull existing future reservations from the channel via Channex and import them as reservations (source = the OTA). Skip entirely if the flag is false. Imported reservations follow the same idempotency rule as webhooks.

### 7.4 Disconnect

Explicit disconnect action → state `disconnected`. Existing reservations remain untouched. No Channex property deletion.

## 8. Module 4 — Calendar + Rates & Availability (one surface)

### 8.1 Calendar view

- Multi-listing rows × dates columns (timeline style), month navigation, minimum 3-month forward view.
- Reservations rendered as bars, color-coded by source (Booking.com / Airbnb / manual). Click → reservation detail.
- Manual blocks rendered distinctly from reservations.

### 8.2 Rates model (three layers, nothing more)

1. **Default rate** — one price on the Listing.
2. **Date overrides** — price for a date range. Stored as ranges; flattened per-date on push.
3. **Blocks** — close a date range (reason: free text). No price.

No seasons, no percentage rules, no min-stay/CTA/CTD UI (Channex defaults apply). No bulk operations beyond range selection.

### 8.3 Interaction

Select a date range on the calendar (per listing) → popover: set price / block / clear. Every change writes to an **ari_outbox** in the same transaction; a worker batches per-property pushes to Channex (one restrictions call + one availability call), honoring the ~20 ARI/min limit with 429/5xx backoff. NEVER call Channex directly from a save handler and NEVER loop per-date — both fail Channex certification later (see channex-integration.md §4). Push failures (including 200-with-warnings responses) set `sync_error` on the listing and surface on the calendar.

### 8.4 Conflict rule (the only one)

Inventory is 1. If a synced reservation lands on manually blocked dates (or a block is placed over dates that then receive a reservation): **the reservation always wins.** The block is flagged, not the reservation. Conflict surfaces as a `conflict` badge on the reservation and a founder-visible flag. Never auto-cancel anything. Never push a cancellation to an OTA.

## 9. Module 5 — Reservations

### 9.1 Synced (Channex revisions feed + acknowledge — see channex-integration.md §5)

- Webhooks are a trigger only. Ingestion = poll `GET /booking_revisions/feed`, dedupe by revision id, upsert by booking `unique_id`, then `POST .../ack` after local commit. Never ingest from `GET /bookings`. A safety-net poll runs every few minutes regardless of webhooks.
- Statuses from revisions: new / modified / cancelled — apply to the local record. A cancellation MUST trigger an availability push reopening the dates (Channex does not do this for us).
- Guest data arrives incomplete from OTAs: store what arrives; all guest fields editable later (§9.4).

### 9.2 Manual

Create from the reservations screen or calendar: listing, date range (validated against availability with row-lock), guest name, phone, email (optional), source (`manual` / `broker` / `repeat_guest`), price, notes. Optional **B2B guest fields**: tax ID, address, company name (invoice prep for later versions — capture only, no logic).

### 9.3 List + detail views

- List: filterable by listing, source, status, date range. Sane defaults (upcoming first).
- Detail: full reservation, guest data, source, price (original currency + amount + FX rate to EGP captured at booking time — FX from Central Bank of Egypt daily rate, fallback exchangerate.host; store, don't display converted amounts anywhere yet), status history, audit trail.

### 9.4 Status changes (Omnirent-local only)

Editable statuses: `confirmed / cancelled / no_show`, plus system-set `conflict`. **Status changes never write back to Channex or the OTAs.** Cancelling an OTA reservation happens in the OTA extranet and syncs in via webhook. Manual reservations: cancelling frees the dates (releases availability locally and pushes availability open to Channex).

**Edit guest details** action on the detail page: fill/correct guest data on any reservation regardless of source.

## 10. Module 6 — Admin Console (minimal)

Founder-only (`admin` role). Three screens:

1. **Leads** — list, activate (→ org + invite email), reject, resend invite.
2. **Users** — per org: trigger password-reset (set-password email). That's the entire password-reset story of the MVP.
3. **Connection health** — every listing across all orgs: connection state, last sync, last error, conflict flags. Read-only plus a "retry sync" action.

Audit-logged customer impersonation is OUT of the MVP (production build item).

## 11. Schema Notes — Forward-Compatible Fields (create, never read)

Create these now as nullable/defaulted, with zero logic reading them. They exist so production and V2 builds don't require migrations of live data:

- `organizations.subscription_status` (nullable text)
- `organizations.integration_override` (boolean, default false)
- `organizations.type` (default `property_manager`; V2: `broker`)
- `reservations.commission` (nullable jsonb)
- `reservations.source` already includes `broker` as a value
- `listings.visibility` (default `private`; V2: `broker_network`)

## 12. Module 7 — Localization

- Arabic (MSA) + English UI, full RTL for Arabic, via next-intl. Language toggle in the app header, persisted per user.
- "Basic" means: every UI string externalized and translated, layout verified in RTL. It does NOT mean Arabic emails (all emails LTR English in MVP), Arabic PDFs, or localized number/date edge-polish beyond sensible defaults.
- Build i18n in from the first component. Retrofitting RTL is the expensive path — do not defer this module to the end.

## 13. Emails (Resend, outbound only)

MVP sends exactly three: set-password (invite), password-reset (admin-triggered), and sync-error alert to the org owner when a listing enters `sync_error`. Reply-to = the PM's own email. No other email of any kind.

## 14. Testing Discipline (medium, per locked decision)

- Unit tests: FX capture, reservation date-overlap/locking, listing state machine transitions.
- Integration tests: Channex webhook handling (idempotency, out-of-order events), connection flow against Channex staging.
- Manual smoke tests elsewhere. No E2E browser tests.

## 15. Definition of Done for this MVP

1. A founder can activate a lead; the partner sets a password and signs in (Arabic or English).
2. The partner creates a listing, sets a default rate, and connects it to Booking.com and Airbnb via Channex staging.
3. A test reservation made on the OTA staging side appears in Omnirent (webhook) on the calendar and in the list.
4. A manual reservation blocks its dates and pushes availability to Channex; the same dates cannot be double-booked.
5. Date-range price overrides and blocks push to Channex and reflect on the OTA staging side.
6. A backfilled listing imports its declared existing future bookings on connection.
7. Sync errors surface on the listing, the calendar, the admin console, and via email.
8. Every write appears in the audit log; RLS prevents cross-org access (verified by test).

## 16. Open Items (do not resolve unilaterally)

- Channex API: RESOLVED — see `channex-integration.md` in /specs; it governs all Channex-facing behavior and amends §6.1 (contact email/phone/zip promoted to required-for-ready; three channex_* UUID columns added to Listing). Remaining build-time reads listed in its §8.
- Design-system doc (tokens from getomnirent.com): apply when provided; use shadcn defaults until then.
- Channex per-unit contract price ($0.50 vs $1): commercial question, no code impact — ignore.
