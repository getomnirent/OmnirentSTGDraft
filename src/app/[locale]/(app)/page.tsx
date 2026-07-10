import { getTranslations } from 'next-intl/server';
import { createClient } from '@/lib/supabase/server';
import { CheckCircle2, Circle } from 'lucide-react';

// Dashboard + onboarding checklist (§5.6): profile → listings → connect channels.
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
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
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
    </div>
  );
}
