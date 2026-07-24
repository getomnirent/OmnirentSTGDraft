'use client';

import { useState } from 'react';
import { useRouter } from '@/i18n/routing';

// Action buttons for a lead row in the Ops Console. Activate → creates org + owner + generates
// a single-use set-password invite LINK (returned here so the admin can copy it and send it to
// the client directly). Resend → regenerates a fresh link (invalidating the old one). Reject →
// soft-delete with a reason. The invite token is consumed when the client sets their password,
// so the link expires after first use.
export function LeadActions({ id, status }: { id: string; status: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function call(action: 'activate' | 'resend' | 'reject', body?: unknown) {
    setBusy(action);
    setError(null);
    try {
      const res = await fetch(`/api/admin/leads/${id}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error ?? `${action} failed`);
      if (j.inviteLink) setInviteLink(j.inviteLink as string);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function copy() {
    if (!inviteLink) return;
    try {
      await navigator.clipboard.writeText(inviteLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked — the input below lets the admin select + copy manually.
    }
  }

  const isActivated = status === 'activated';
  const isRejected = status === 'rejected';

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {!isActivated && !isRejected && (
          <button
            onClick={() => call('activate')}
            disabled={!!busy}
            className="rounded bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground disabled:opacity-50"
          >
            {busy === 'activate' ? 'Activating…' : 'Activate'}
          </button>
        )}
        {isActivated && (
          <button
            onClick={() => call('resend')}
            disabled={!!busy}
            className="rounded border border-border px-2.5 py-1 text-xs disabled:opacity-50"
          >
            {busy === 'resend' ? 'Generating…' : 'New invite link'}
          </button>
        )}
        {!isActivated && !isRejected && (
          <button
            onClick={() => {
              const reason = window.prompt('Reason for rejecting this lead?') ?? undefined;
              if (reason !== undefined) call('reject', { reason });
            }}
            disabled={!!busy}
            className="rounded border border-red-300 px-2.5 py-1 text-xs text-red-700 disabled:opacity-50"
          >
            {busy === 'reject' ? 'Rejecting…' : 'Reject'}
          </button>
        )}
        {error && <span className="text-xs text-red-600">{error}</span>}
      </div>

      {inviteLink && (
        <div className="rounded-md border border-border bg-muted/40 p-2">
          <p className="mb-1 text-xs font-medium text-foreground">
            Invite link — send this to the client to set their password:
          </p>
          <div className="flex items-center gap-2">
            <input
              readOnly
              value={inviteLink}
              onFocus={(e) => e.currentTarget.select()}
              className="w-full rounded border border-border bg-background px-2 py-1 text-xs"
            />
            <button
              onClick={copy}
              className="shrink-0 rounded bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground"
            >
              {copied ? 'Copied ✓' : 'Copy'}
            </button>
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Single-use — expires once the client sets their password.
          </p>
        </div>
      )}
    </div>
  );
}
