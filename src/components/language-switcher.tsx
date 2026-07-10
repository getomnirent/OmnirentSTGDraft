'use client';

import { useLocale } from 'next-intl';
import { usePathname, useRouter } from '@/i18n/routing';
import { useTransition } from 'react';

// Language toggle (§12). Persists the choice to the user's profile and switches the route
// locale (which flips <html dir> in the layout).
export function LanguageSwitcher() {
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();

  const switchTo = (next: 'en' | 'ar') => {
    startTransition(async () => {
      // Persist per-user (best-effort; ignore failure for signed-out visitors).
      await fetch('/api/profile/locale', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ locale: next }),
      }).catch(() => {});
      router.replace(pathname, { locale: next });
    });
  };

  return (
    <div className="flex items-center gap-1 text-sm" aria-busy={pending}>
      <button
        onClick={() => switchTo('en')}
        className={locale === 'en' ? 'font-semibold' : 'text-muted-foreground'}
      >
        EN
      </button>
      <span className="text-muted-foreground">/</span>
      <button
        onClick={() => switchTo('ar')}
        className={locale === 'ar' ? 'font-semibold' : 'text-muted-foreground'}
      >
        ع
      </button>
    </div>
  );
}
