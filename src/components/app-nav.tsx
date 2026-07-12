import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/routing';
import { Building2, Calendar, ClipboardList, LayoutDashboard, Shield } from 'lucide-react';
import { LanguageSwitcher } from './language-switcher';

// Left sidebar for the authenticated app, matching the design mockups: brand logo at
// top, vertical nav, user chip pinned to the bottom. Uses logical spacing (ps/pe, start)
// so the whole rail mirrors to the right edge under RTL (§12).
export async function AppNav({ isAdmin, userLabel }: { isAdmin: boolean; userLabel?: string }) {
  const t = await getTranslations('nav');
  const items = [
    { href: '/', label: t('dashboard'), icon: LayoutDashboard },
    { href: '/listings', label: t('listings'), icon: Building2 },
    { href: '/calendar', label: t('calendar'), icon: Calendar },
    { href: '/reservations', label: t('reservations'), icon: ClipboardList },
  ];

  const initial = (userLabel?.trim()?.[0] ?? 'U').toUpperCase();

  return (
    <aside className="flex w-60 shrink-0 flex-col border-e border-border bg-muted/30">
      <div className="flex items-center gap-2 px-5 py-5">
        <span className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-sm font-bold text-primary-foreground">
          O
        </span>
        <span className="text-lg font-semibold text-primary">Omnirent</span>
      </div>

      <nav className="flex-1 px-3">
        <ul className="space-y-1 text-sm">
          {items.map((it) => (
            <li key={it.href}>
              <Link
                href={it.href}
                className="flex items-center gap-2.5 rounded-md px-3 py-2 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <it.icon className="h-4 w-4" />
                {it.label}
              </Link>
            </li>
          ))}
          {isAdmin && (
            <li>
              <Link
                href="/admin"
                className="flex items-center gap-2.5 rounded-md px-3 py-2 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <Shield className="h-4 w-4" />
                {t('admin')}
              </Link>
            </li>
          )}
        </ul>
      </nav>

      <div className="border-t border-border p-3">
        <div className="mb-3 px-1">
          <LanguageSwitcher />
        </div>
        <div className="flex items-center gap-2.5 rounded-md px-2 py-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/15 text-sm font-semibold text-primary">
            {initial}
          </span>
          <span className="truncate text-sm text-foreground">{userLabel ?? 'Account'}</span>
        </div>
      </div>
    </aside>
  );
}
