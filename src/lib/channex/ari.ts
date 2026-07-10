import { channex, extractWarnings, type ChannexResponse } from './client';

// ARI (rates & availability). Two SEPARATE endpoints, never mixed in one call (§4):
//   - restrictions → keyed by rate_plan_id, rate in integer minor units, rate > 0
//   - availability → keyed by room_type_id, integer (0 or 1 for us)
// Both accept date_from/date_to ranges + multiple value objects per call, processed
// FIFO last-win — so "whole range at base, then override sub-ranges" is ONE call (§4).

export interface RestrictionValue {
  property_id: string;
  rate_plan_id: string;
  date_from: string; // YYYY-MM-DD
  date_to: string; // inclusive
  rate: number; // integer minor units, > 0
}

export interface AvailabilityValue {
  property_id: string;
  room_type_id: string;
  date_from: string;
  date_to: string;
  availability: number; // 0 or 1
}

export interface AriPushResult {
  taskId: string | null;
  warnings: string[];
  ok: boolean; // false when warnings present (rejected values) — surfaces as sync_error (§4.1)
}

function resultFrom(res: ChannexResponse<{ id?: string; task_id?: string }>): AriPushResult {
  const warnings = extractWarnings(res);
  const taskId =
    (res.data as { id?: string; task_id?: string } | undefined)?.task_id ??
    (res.data as { id?: string } | undefined)?.id ??
    (res.meta?.task_id as string | undefined) ??
    null;
  return { taskId, warnings, ok: warnings.length === 0 };
}

// One batched restrictions call for a property (§4.1 — never loop per-date).
export async function pushRestrictions(values: RestrictionValue[]): Promise<AriPushResult> {
  if (values.length === 0) return { taskId: null, warnings: [], ok: true };
  const res = await channex.post<{ id?: string; task_id?: string }>('/restrictions', {
    values: values.map((v) => ({
      property_id: v.property_id,
      rate_plan_id: v.rate_plan_id,
      date_from: v.date_from,
      date_to: v.date_to,
      rate: v.rate,
    })),
  });
  return resultFrom(res);
}

// One batched availability call for a property (§4.1).
export async function pushAvailability(values: AvailabilityValue[]): Promise<AriPushResult> {
  if (values.length === 0) return { taskId: null, warnings: [], ok: true };
  const res = await channex.post<{ id?: string; task_id?: string }>('/availability', {
    values: values.map((v) => ({
      property_id: v.property_id,
      room_type_id: v.room_type_id,
      date_from: v.date_from,
      date_to: v.date_to,
      availability: v.availability,
    })),
  });
  return resultFrom(res);
}
