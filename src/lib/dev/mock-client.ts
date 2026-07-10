import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { seed } from './mock-data';
import { overlaps } from '@/lib/domain/reservations';

// Local standalone mode (DEV_MOCK=1): a real, WRITABLE, file-persisted store that stands in
// for Supabase so the app functions end-to-end on one machine with no cloud/auth/email.
// Data survives restarts. Inert in production (see isMockMode). This is NOT the production
// data path — a real deploy uses Postgres + RLS + the SQL functions in supabase/migrations.

export function isMockMode(): boolean {
  return process.env.DEV_MOCK === '1' && process.env.NODE_ENV !== 'production';
}

type Row = Record<string, any>;
type Store = Record<string, Row[]>;

const DATA_FILE = join(process.cwd(), '.local-data', 'omnirent.json');

let store: Store | null = null;

function load(): Store {
  if (store) return store;
  if (existsSync(DATA_FILE)) {
    try {
      store = JSON.parse(readFileSync(DATA_FILE, 'utf8')) as Store;
      return store;
    } catch {
      /* fall through to seed */
    }
  }
  // First run: seed with sample data so the app isn't empty.
  store = JSON.parse(JSON.stringify(seed)) as Store;
  persist();
  return store;
}

function persist() {
  if (!store) return;
  mkdirSync(dirname(DATA_FILE), { recursive: true });
  writeFileSync(DATA_FILE, JSON.stringify(store, null, 2), 'utf8');
}

function table(name: string): Row[] {
  const s = load();
  if (!s[name]) s[name] = [];
  return s[name];
}

const nowIso = () => new Date().toISOString();

type Predicate = (r: Row) => boolean;
type Mode = 'select' | 'insert' | 'update' | 'upsert' | 'delete';

class LocalQuery implements PromiseLike<{ data: any; count: number; error: any }> {
  private filters: Predicate[] = [];
  private sort: { col: string; ascending: boolean } | null = null;
  private limitN: number | null = null;
  private headOnly = false;
  private wantCount = false;
  private mode: Mode = 'select';
  private payload: any = null;
  private conflictKey: string | null = null;
  private ran: { data: any; count: number; error: any } | null = null;

  constructor(private name: string) {}

  select(_cols?: string, opts?: { count?: string; head?: boolean }) {
    if (opts?.count) this.wantCount = true;
    if (opts?.head) this.headOnly = true;
    return this;
  }
  insert(rows: Row | Row[]) { this.mode = 'insert'; this.payload = rows; return this; }
  update(patch: Row) { this.mode = 'update'; this.payload = patch; return this; }
  upsert(row: Row, opts?: { onConflict?: string }) {
    this.mode = 'upsert'; this.payload = row; this.conflictKey = opts?.onConflict ?? null; return this;
  }
  delete() { this.mode = 'delete'; return this; }

  eq(col: string, val: any) { this.filters.push((r) => r[col] === val); return this; }
  neq(col: string, val: any) { this.filters.push((r) => r[col] !== val); return this; }
  is(col: string, val: any) {
    this.filters.push((r) => (val === null ? r[col] === null || r[col] === undefined : r[col] === val));
    return this;
  }
  in(col: string, arr: any[]) { this.filters.push((r) => arr.includes(r[col])); return this; }
  lte(col: string, val: any) { this.filters.push((r) => r[col] != null && r[col] <= val); return this; }
  gte(col: string, val: any) { this.filters.push((r) => r[col] != null && r[col] >= val); return this; }
  lt(col: string, val: any) { this.filters.push((r) => r[col] != null && r[col] < val); return this; }
  gt(col: string, val: any) { this.filters.push((r) => r[col] != null && r[col] > val); return this; }
  order(col: string, opts?: { ascending?: boolean }) { this.sort = { col, ascending: opts?.ascending ?? true }; return this; }
  limit(n: number) { this.limitN = n; return this; }

  private match(): Row[] {
    return table(this.name).filter((r) => this.filters.every((f) => f(r)));
  }

  private withDefaults(row: Row): Row {
    return {
      id: row.id ?? randomUUID(),
      created_at: row.created_at ?? nowIso(),
      updated_at: row.updated_at ?? nowIso(),
      deleted_at: row.deleted_at ?? null,
      ...row,
    };
  }

  private run(): { data: any; count: number; error: any } {
    if (this.ran) return this.ran;
    const rows = table(this.name);

    if (this.mode === 'insert') {
      const incoming = (Array.isArray(this.payload) ? this.payload : [this.payload]).map((r) => this.withDefaults(r));
      rows.push(...incoming);
      persist();
      this.ran = { data: incoming, count: incoming.length, error: null };
      return this.ran;
    }
    if (this.mode === 'upsert') {
      const incoming = this.withDefaults(this.payload);
      const keys = (this.conflictKey ?? 'id').split(',').map((k) => k.trim());
      const idx = rows.findIndex((r) => keys.every((k) => r[k] === incoming[k]));
      if (idx >= 0) rows[idx] = { ...rows[idx], ...this.payload, updated_at: nowIso() };
      else rows.push(incoming);
      persist();
      this.ran = { data: [idx >= 0 ? rows[idx] : incoming], count: 1, error: null };
      return this.ran;
    }
    if (this.mode === 'update') {
      const matched = this.match();
      matched.forEach((r) => Object.assign(r, this.payload, { updated_at: nowIso() }));
      persist();
      this.ran = { data: matched, count: matched.length, error: null };
      return this.ran;
    }
    if (this.mode === 'delete') {
      const matched = new Set(this.match());
      store![this.name] = rows.filter((r) => !matched.has(r));
      persist();
      this.ran = { data: [...matched], count: matched.size, error: null };
      return this.ran;
    }

    // select
    let out = this.match();
    if (this.sort) {
      const { col, ascending } = this.sort;
      out = [...out].sort((a, b) => (a[col] > b[col] ? 1 : a[col] < b[col] ? -1 : 0) * (ascending ? 1 : -1));
    }
    if (this.limitN != null) out = out.slice(0, this.limitN);
    this.ran = { data: out, count: out.length, error: null };
    return this.ran;
  }

  async maybeSingle() {
    const { data } = this.run();
    return { data: (data as Row[])[0] ?? null, error: null };
  }
  async single() {
    const { data } = this.run();
    const r = (data as Row[])[0] ?? null;
    return { data: r, error: r ? null : { message: 'no rows' } };
  }

  then<T>(onfulfilled: (v: { data: any; count: number; error: any }) => T) {
    const res = this.run();
    const payload = this.headOnly
      ? { data: null, count: res.count, error: null }
      : this.mode === 'select'
        ? { data: res.data, count: res.count, error: null }
        : { data: null, count: res.count, error: null };
    return Promise.resolve(onfulfilled(payload));
  }
}

// Local implementations of the SQL domain functions the write paths call.
async function rpc(name: string, p: Row): Promise<{ data: any; error: any }> {
  const listings = table('listings');
  const reservations = table('reservations');

  if (name === 'create_manual_reservation') {
    const listing = listings.find((l) => l.id === p.p_listing && l.org_id === p.p_org && !l.deleted_at);
    if (!listing) return { data: null, error: { message: 'listing not found' } };

    const active = reservations.filter(
      (r) => r.listing_id === p.p_listing && !r.deleted_at && r.status !== 'cancelled',
    );
    const conflict = active.some((r) =>
      overlaps({ checkin: p.p_checkin, checkout: p.p_checkout }, { checkin: r.checkin, checkout: r.checkout }),
    );
    if (conflict) return { data: null, error: { message: 'reservations_no_overlap' } };

    const id = randomUUID();
    reservations.push({
      id, org_id: p.p_org, listing_id: p.p_listing, source: p.p_source, status: 'confirmed',
      checkin: p.p_checkin, checkout: p.p_checkout, guest_name: p.p_guest_name,
      guest_email: p.p_guest_email, guest_phone: p.p_guest_phone, currency: p.p_currency,
      amount_minor: p.p_amount_minor, fx_rate_to_egp: p.p_fx_rate, fx_captured_at: p.p_fx_at,
      notes: p.p_notes, deleted_at: null, created_at: nowIso(),
      listings: { internal_title: listing.internal_title },
    });
    table('audit_log').push({
      id: randomUUID(), org_id: p.p_org, actor_id: p.p_actor, actor_kind: 'user',
      entity: 'reservation', entity_id: id, action: 'create', created_at: nowIso(),
    });
    persist();
    return { data: id, error: null };
  }

  if (name === 'cancel_reservation') {
    const r = reservations.find((x) => x.id === p.p_res);
    if (!r) return { data: null, error: { message: 'not found' } };
    r.status = 'cancelled';
    persist();
    return { data: null, error: null };
  }

  if (name === 'apply_rate_override') {
    table('rate_overrides').push({
      id: randomUUID(), listing_id: p.p_listing, date_from: p.p_from, date_to: p.p_to,
      rate_minor: p.p_rate_minor, deleted_at: null, created_at: nowIso(),
    });
    persist();
    return { data: null, error: null };
  }

  if (name === 'apply_block') {
    const id = randomUUID();
    table('blocks').push({
      id, listing_id: p.p_listing, date_from: p.p_from, date_to: p.p_to,
      reason: p.p_reason, conflicted: false, deleted_at: null, created_at: nowIso(),
    });
    persist();
    return { data: id, error: null };
  }

  if (name === 'clear_range') {
    const intersects = (a: string, b: string) => !(p.p_to < a || p.p_from > b);
    for (const t of ['rate_overrides', 'blocks']) {
      table(t).forEach((r) => {
        if (!r.deleted_at && intersects(r.date_from, r.date_to)) r.deleted_at = nowIso();
      });
    }
    persist();
    return { data: null, error: null };
  }

  // enqueue_* and anything else: no-op in local mode.
  return { data: null, error: null };
}

export function createMockClient(): any {
  return {
    from(name: string) {
      return new LocalQuery(name);
    },
    rpc,
    auth: {
      getUser: async () => ({ data: { user: { id: 'dev-user', email: 'demo@omnirent.local' } }, error: null }),
      admin: {
        generateLink: async () => ({ data: { user: { id: 'dev-user' }, properties: { action_link: '#' } }, error: null }),
        getUserById: async () => ({ data: { user: { email: 'demo@omnirent.local' } }, error: null }),
      },
    },
  };
}
