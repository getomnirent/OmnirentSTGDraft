import { Resend } from 'resend';
import { env } from './env';

// Resend, outbound transactional ONLY (§13). MVP sends exactly three emails:
//   1. set-password (invite)   2. password-reset (admin-triggered)   3. sync-error alert
// All emails are LTR English in MVP (§12). Reply-to = the PM's own email where relevant.

function client(): Resend | null {
  const key = env.resendApiKey();
  return key ? new Resend(key) : null;
}

async function send(opts: { to: string; subject: string; html: string; replyTo?: string }) {
  const c = client();
  if (!c) {
    // No key configured (local dev) — log instead of failing the caller.
    console.info('[email:skipped]', opts.subject, '→', opts.to);
    return;
  }
  await c.emails.send({
    from: env.emailFrom(),
    to: opts.to,
    subject: opts.subject,
    html: opts.html,
    replyTo: opts.replyTo,
  });
}

export function sendSetPasswordEmail(to: string, link: string) {
  return send({
    to,
    subject: 'Set your Omnirent password',
    html: `<p>Welcome to Omnirent. Set your password to sign in:</p>
           <p><a href="${link}">Set password</a></p>`,
  });
}

export function sendPasswordResetEmail(to: string, link: string) {
  return send({
    to,
    subject: 'Reset your Omnirent password',
    html: `<p>A password reset was requested for your account.</p>
           <p><a href="${link}">Set a new password</a></p>`,
  });
}

export function sendSyncErrorEmail(to: string, listingTitle: string, error: string, replyTo?: string) {
  return send({
    to,
    replyTo,
    subject: `Sync error on “${listingTitle}”`,
    html: `<p>Omnirent hit a sync error connecting your listing to a channel.</p>
           <p><strong>${listingTitle}</strong></p>
           <pre>${error}</pre>
           <p>Open the listing in Omnirent to retry the sync.</p>`,
  });
}
