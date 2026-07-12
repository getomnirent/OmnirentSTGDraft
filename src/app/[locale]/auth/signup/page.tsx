'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';
import { CheckCircle2 } from 'lucide-react';

// Public "request access" page (§5.1). NOT self-serve registration: submitting creates a
// Lead (POST /api/leads) — no account, no password. A founder later activates the lead,
// which triggers the set-password invite email. Mirrors the "List once. Reach everywhere."
// landing panel in the design mockups.
export default function SignupPage() {
  const t = useTranslations('signup');
  const tAuth = useTranslations('auth');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const fd = new FormData(e.currentTarget);
    const unitsRaw = (fd.get('approxUnitCount') as string) || '';
    const payload: Record<string, unknown> = {
      name: (fd.get('name') as string)?.trim(),
      email: (fd.get('email') as string)?.trim(),
    };
    const phone = (fd.get('phone') as string)?.trim();
    const companyName = (fd.get('companyName') as string)?.trim();
    if (phone) payload.phone = phone;
    if (companyName) payload.companyName = companyName;
    if (unitsRaw) payload.approxUnitCount = Number(unitsRaw);

    try {
      const res = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(t('error'));
      // Both a fresh lead and a deduped one are a success from the applicant's view.
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('error'));
    } finally {
      setBusy(false);
    }
  }

  const input =
    'w-full rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary';

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Brand panel (dark-green), matching the landing mockup. Hidden on small screens. */}
      <div className="hidden flex-col justify-between bg-brand-dark p-10 text-brand-dark-foreground lg:flex">
        <span className="text-lg font-semibold">Omnirent</span>
        <div>
          <h1 className="text-3xl font-semibold leading-tight">{t('title')}</h1>
          <p className="mt-4 max-w-sm text-sm opacity-80">{t('subtitle')}</p>
        </div>
        <span className="text-xs opacity-60">© Omnirent</span>
      </div>

      {/* Form / success side. */}
      <div className="flex flex-col justify-center px-6 py-12">
        <div className="mx-auto w-full max-w-md">
          {done ? (
            <div className="space-y-4 text-center">
              <CheckCircle2 className="mx-auto h-12 w-12 text-primary" />
              <h2 className="text-2xl font-semibold">{t('successTitle')}</h2>
              <p className="text-sm text-muted-foreground">{t('successBody')}</p>
              <Link
                href="/auth/login"
                className="inline-block rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground"
              >
                {t('backToSignIn')}
              </Link>
            </div>
          ) : (
            <>
              {/* Title shown here too for the mobile layout where the brand panel is hidden. */}
              <h2 className="text-2xl font-semibold lg:hidden">{t('title')}</h2>
              <p className="mb-6 mt-2 text-sm text-muted-foreground lg:mt-0">{t('subtitle')}</p>

              <form onSubmit={onSubmit} className="space-y-4">
                <label className="block space-y-1">
                  <span className="text-xs text-muted-foreground">{t('name')} *</span>
                  <input name="name" required autoComplete="name" className={input} />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-muted-foreground">{t('email')} *</span>
                  <input name="email" type="email" required autoComplete="email" className={input} />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-muted-foreground">{t('phone')}</span>
                  <input name="phone" type="tel" autoComplete="tel" className={input} />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-muted-foreground">{t('companyName')}</span>
                  <input name="companyName" autoComplete="organization" className={input} />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-muted-foreground">{t('approxUnitCount')}</span>
                  <input name="approxUnitCount" type="number" min="1" step="1" className={input} />
                </label>

                {error && <p className="text-sm text-red-600">{error}</p>}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
                >
                  {busy ? t('submitting') : t('submit')}
                </button>
              </form>

              <p className="mt-6 text-center text-sm text-muted-foreground">
                {t('haveAccount')}{' '}
                <Link href="/auth/login" className="font-medium text-primary hover:underline">
                  {tAuth('signIn')}
                </Link>
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
