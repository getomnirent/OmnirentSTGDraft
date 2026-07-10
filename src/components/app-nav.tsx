import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/routing';
import { Building2, Calendar, ClipboardList, LayoutDashboard, Shield } from 'lucide-react';
import { LanguageSwitcher } from './language-switcher';

// Top nav shell for the authenticated app. Uses logical spacing so it mirrors under RTL.
export async function AppNav({ isAdmin }: { isAdmin: boolean }) {
  const t = await getTranslations('nav');
  const items = [
    { href: '/', label: t('dashboard'), icon: LayoutDashboard },
    { href: '/listings', label: t('listings'), icon: Building2 },
    { href: '/calendar', label: t('calendar'), icon: Calendar },
    { href: '/reservations', label: t('reservations'), icon: ClipboardList },
  ];

  return (
    <header className="border-b border-border">
      <nav className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
        <div className="flex items-center gap-6">
          <span className="text-lg font-semibold text-primary">Omnirent</span>
          <ul className="flex items-center gap-4 text-sm">
            {items.map((it) => (
              <li key={it.href}>
                <Link href={it.href} className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground">
                  <it.icon className="h-4 w-4" />
                  {it.label}
                </Link>
              </li>
            ))}
            {isAdmin && (
              <li>
                <Link href="/admin" className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground">
                  <Shield className="h-4 w-4" />
                  {t('admin')}
                </Link>
              </li>
            )}
          </ul>
        </div>
        <LanguageSwitcher />
      </nav>
    </header>
  );
}
