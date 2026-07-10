# Channex Integration Spec — Module 3/4/5 Addendum to MVP.md

Source: docs.channex.io (PMS Integration Guide, Properties/Room Types/Rate Plans Collections, ARI, Bookings Collection, PMS Certification Tests, Booking.com test accounts). Reviewed July 2026. This file governs everything Channex-facing. Where it conflicts with MVP.md, this file wins; MVP.md has been patched to match.

Base URL (staging): `https://staging.channex.io/api/v1`
Auth: single API key in headers, one account, all properties under it.

---

## 1. Entity mapping (flat Listing → Channex 1:1:1)

On first connection of a Listing, create in order and store all three UUIDs on the listing row:

1. **Property** — `POST /properties`
   - `title`, `currency` required at creation. `email`, `phone`, `address`, `city`, `country`, `zip_code`, `latitude`, `longitude` are optional at creation but **required at first channel connection** — so Omnirent treats all of them as required for `ready` state.
   - `property_type: "apartment"` always (Channex bills differently for hotel vs apartment — never send "hotel").
   - `timezone: "Africa/Cairo"`.
   - `settings`: leave `allow_availability_autoupdate_on_confirmation` (read-only true); set `allow_availability_autoupdate_on_modification: false` and `allow_availability_autoupdate_on_cancellation: false` (Channex-recommended). **Consequence: Channex will NOT reopen availability when a booking is cancelled or modified — Omnirent must push the availability update itself (see §4.3).**
   - `settings.min_stay_type: "arrival"` (we expose no min-stay UI; simplest mode).
   - Photos live in `content.photos`, position 0 = cover. **Photo updates are full-replace: sending N photos deletes all others. Every property update must send the complete photo list.**
2. **Room Type** — `POST /room_types`: title + occupancy (from listing max adults/children). Occupancy caps rate plan occupancy — keep them equal.
3. **Rate Plan** — `POST /rate_plans`: `sell_mode: "per_room"`, `rate_mode: "manual"`, one option `{occupancy: <max>, is_primary: true, rate: 0}`, currency = property currency. Created rate plans default to rate 0 / min-stay 1 / stop-sell off; real values go via ARI immediately after (§4).

Currency: rate plan currency **must equal** property currency or channel mapping fails. Staging Booking.com test properties are GBP — staging listings must be GBP. Deletion: property delete is blocked while channels exist (`force=true` exists; never use it in code).

## 2. Listing field list — reconciliation against MVP.md §6.1

MVP.md §6.1 stands with these adjustments:
- **Promote to required-for-ready:** contact email, contact phone, zip code (were implicit; Channex demands them at connection time).
- **Add:** internal `channex_property_id`, `channex_room_type_id`, `channex_rate_plan_id` (nullable until first connection).
- **Confirmed absent, correctly:** amenities (Channex `facilities` is optional — stays cut), taxes (default tax set applies), meal types, multiple occupancy pricing.

## 3. Channel connection flow

Per-channel connection/mapping uses the Channel API + per-OTA guides (Booking.com guide, Airbnb guide). Implementation reads those two pages at build time; this spec fixes only the behavior:
- Connection = create channel → map room type + rate plan → activate. **Mapping rooms only is not enough — rates must be mapped or the channel never activates.**
- Staging Booking.com: use the shared test property IDs (5868189, 6519420, GBP). "Channel Already Exists" → try another ID from the list, then email support@channex.io to clear it. Test properties get wiped periodically — staging state is disposable by design; nothing in Omnirent may assume Channex staging state persists.
- No extranet access on test accounts; test bookings are made via the booking.com `?test=1` URLs with card 4111-1111-1111-1111.

## 4. ARI (rates & availability) — this is the part certification fails people on

Two separate endpoints, never mixed in one call:
- **Rates/restrictions** → `POST /restrictions`, keyed by `rate_plan_id`. Rate as integer minor units (e.g. 20000 = 200.00) — pick integer form and never mix. Rate must be > 0.
- **Availability** → `POST /availability`, keyed by `room_type_id`, integer. For us always 0 or 1.

Both accept `date_from`/`date_to` ranges and multiple value objects per call, processed FIFO (last-win) — so "whole range at base rate, then override sub-ranges" is one call.

### 4.1 Outbox, not direct calls — REQUIRED ARCHITECTURE
Rate limit is ~20 ARI calls/min and certification explicitly rejects: per-date loops, direct API calls from save handlers, and timer-based full syncs. Therefore:
- Every rate/block/availability change writes an **ari_outbox** row (listing, kind, date range, payload) inside the same transaction as the domain change.
- A worker drains the outbox, **batches all pending changes per property into one restrictions call + one availability call**, honors the limit, retries 429/5xx with backoff, and marks rows sent with the returned task ID.
- ARI responses return `200 OK` **with warnings for rejected values** — success status is not success; parse `meta.warnings` and surface rejects as sync errors.

### 4.2 Full sync
One function: push 500 days of availability (1 call) + 500 days of rates/restrictions (1 call) for a property. Triggered on: first connection, recovery from `sync_error`, and admin "retry sync". Never on a timer. (Certification test #1 is exactly this.)

### 4.3 Availability derivation (inventory of 1)
`availability(date) = 0` if an active reservation or block covers it, else `1`. Push on every reservation create/cancel, block create/remove, and backfill import. Because autoupdate-on-cancellation is off (§1), **a cancellation synced from an OTA must trigger an outbox availability push reopening those dates** — this is not optional; without it, cancelled dates stay closed on the other channel forever.

## 5. Receiving bookings — ARCHITECTURE CHANGE vs MVP.md §9.1

Channex's required pattern is **feed + acknowledge**, not webhook-payload-as-truth:

1. Webhook (booking notification) is a **trigger only**.
2. On trigger — and on a safety-net poll every few minutes — call `GET /booking_revisions/feed` (ordered `inserted_at asc`). **Never consume `GET /bookings` for ingestion; certification requires the revisions feed.**
3. For each revision: dedupe on revision `id` (idempotency key; `unique_id` like `BDC-…`/`ABB-…` identifies the booking across revisions), upsert the local reservation by `unique_id`, apply `status` (`new`/`modified`/`cancelled`), derive availability pushes (§4.3).
4. **`POST /booking_revisions/:id/ack` after successful local commit.** Unacked revisions are re-served for 30 minutes and then trigger warning emails from Channex; ack is mandatory for certification. Ack only after the DB transaction commits — crash between commit and ack yields a duplicate feed item, which dedupe absorbs.

Payload notes: amounts arrive as strings with per-day breakdown (`rooms[].days`); `ota_commission` present for Booking.com/Airbnb — store it on the reservation (useful later, free now); guest data (`customer`) is frequently partial, especially Airbnb (aliased emails, null address) — feeds the existing edit-guest-details requirement; `guarantee` (card data) is masked on the standard endpoint — we are **not** PCI-certified, we never call `secure-staging`/`secure.channex.io`, and we never store the guarantee object, masked or not. `payment_collect` (`ota`/`property`/null) is worth storing on the reservation — it tells the PM whether the guest already paid.

## 6. Certification posture (production gate, not MVP gate)

Certification is a live screenshare where Channex watches ARI calls fire from real UI actions in the main codebase. Scripted/faked test harnesses fail it. What this means for the MVP build even though certification is a later gate:
- The outbox (§4.1) must be the one and only path from UI actions to Channex from day one. If the MVP ships direct calls "temporarily," the production build inherits a certification failure.
- Channex explicitly accommodates single-room/single-rate vacation-rental models — the flat Listing maps cleanly; multi-rate tests get adapted to one room/one rate and noted on the form. Our data model is not a certification liability.
- Booking ack + revisions-feed usage are certification checks. They're in the MVP path already per §5.

## 7. Definition of done additions (extends MVP.md §15)

9. A rate change made in the Omnirent UI lands in Channex as one batched restrictions call via the outbox (verifiable by task ID), not one call per date.
10. Cancelling a staging OTA booking reopens those dates on the other channel (availability push fired).
11. Every consumed booking revision is acked; the feed drains to empty after processing.
12. A full sync pushes 500 days in exactly 2 API calls per property.

## 8. Open items for this module

- Webhook subscription setup (`Webhook Collection` page) — read at build time; if staging webhooks prove unreliable, the safety-net poll in §5.2 is the fallback and the MVP is not blocked.
- Airbnb-specific connection ceremony — read the Airbnb mapping guide + test-accounts page at build time; Booking.com is primary per the staging runbook.
- Room Types create payload details — read `room-types-collection` at build time (title + occupancy confirmed as the core requirement).
