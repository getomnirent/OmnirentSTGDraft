import { getTranslations } from 'next-intl/server';
import { createClient } from '@/lib/supabase/server';
import { CheckCircle2, Circle } from 'lucide-react';

// Dashboard + onboarding (§5.6): dark-green hero banner over a "Getting started"
// checklist card (profile → listings → connect channels), matching the design mockups.
// Checklist is dismissible; state persisted on the profile.
export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const t = await getTranslations('onboarding');
  const db = createClient();

  const [{ data: profile }, { count: listingCount }, { count: connectedCount }] = await Promise.all([
    db.from('profiles').select('full_name, onboarding_dismissed').maybeSingle(),
    db.from('listings').select('id', { count: 'exact', head: true }).is('deleted_at', null),
    db
      .from('listings')
      .select('id', { count: 'exact', head: true })
      .eq('state', 'connected')
      .is('deleted_at', null),
  ]);

  const steps = [
    { key: 'profile', label: t('profile'), done: !!profile?.full_name },
    { key: 'listings', label: t('listings'), done: (listingCount ?? 0) > 0 },
    { key: 'connect', label: t('connect'), done: (connectedCount ?? 0) > 0 },
  ];

  if (profile?.onboarding_dismissed) {
    return <h1 className="text-2xl font-semibold">Omnirent</h1>;
  }

  return (
    <div className="space-y-6">
      {/* Hero banner (mockup screen 1). Dark-green surface, white copy. */}
      <div className="rounded-xl bg-brand-dark p-8 text-brand-dark-foreground">
        <p className="text-sm/6 opacity-80">{t('title')}</p>
        <h1 className="mt-1 text-2xl font-semibold">{t('heroTitle')}</h1>
        <p className="mt-2 max-w-xl text-sm opacity-80">{t('heroSubtitle')}</p>
      </div>

      {/* Getting-started checklist card. */}
      <section className="rounded-xl border border-border p-6">
        <h2 className="mb-4 text-sm font-semibold text-muted-foreground">{t('gettingStarted')}</h2>
        <ul className="space-y-3">
          {steps.map((s) => (
            <li key={s.key} className="flex items-center gap-3 rounded-lg border border-border p-4">
              {s.done ? (
                <CheckCircle2 className="h-5 w-5 text-primary" />
              ) : (
                <Circle className="h-5 w-5 text-muted-foreground" />
              )}
              <span className={s.done ? 'text-muted-foreground line-through' : ''}>{s.label}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
