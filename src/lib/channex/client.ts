import { env } from '@/lib/env';

// Thin REST/JSON client for the Channex WhiteLabel API (staging).
// Single API key, one account, all properties under it (MVP.md §1).
//
// Channex quirks this client encodes:
//  - ARI responses return 200 OK WITH warnings for rejected values — callers must parse
//    meta.warnings; HTTP 200 is not success (§4.1). This client returns the parsed body
//    and never throws on 200; it throws only on transport / non-2xx errors.
//  - 429 / 5xx are retryable — surfaced via ChannexError.retryable so the outbox worker
//    applies backoff (§4.1).

export class ChannexError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: unknown,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'ChannexError';
  }
}

export interface ChannexMeta {
  warnings?: Array<{ code?: string; title?: string; description?: string; [k: string]: unknown }>;
  [k: string]: unknown;
}

export interface ChannexResponse<T = unknown> {
  data?: T;
  meta?: ChannexMeta;
  errors?: unknown;
}

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';

async function request<T>(
  method: Method,
  path: string,
  body?: unknown,
): Promise<ChannexResponse<T>> {
  const url = `${env.channexBaseUrl()}${path}`;
  const res = await fetch(url, {
    method,
    headers: {
      'user-api-key': env.channexApiKey(),
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
  });

  let json: ChannexResponse<T> | null = null;
  const text = await res.text();
  try {
    json = text ? (JSON.parse(text) as ChannexResponse<T>) : null;
  } catch {
    json = null;
  }

  if (!res.ok) {
    const retryable = res.status === 429 || res.status >= 500;
    throw new ChannexError(
      `Channex ${method} ${path} failed: ${res.status}`,
      res.status,
      json ?? text,
      retryable,
    );
  }

  // 200 — may still carry warnings; caller inspects meta.warnings.
  return json ?? ({} as ChannexResponse<T>);
}

export const channex = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, body),
  del: <T>(path: string) => request<T>('DELETE', path),
};

// Warnings on an ARI response mean values were rejected — treat as sync error (§4.1).
export function extractWarnings(res: ChannexResponse): string[] {
  const w = res.meta?.warnings ?? [];
  return w.map((x) => x.description || x.title || x.code || JSON.stringify(x));
}
