import { redirect } from 'next/navigation';
import { getSession } from '@/lib/api/session';
import { Link } from '@/i18n/routing';
import { Users, Activity } from 'lucide-react';
import { LanguageSwitcher } from '@/components/language-switcher';
import { SignOutButton } from '@/components/admin/sign-out-button';

// Founder / Ops Console shell — a SEPARATE dashboard from the client app.
// Distinct branding + its own nav (no client menu items). Admin-only: anyone without
// is_admin is bounced to the client app root.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect('/auth/login');
  if (!session.isAdmin) redirect('/');

  const items = [
    { href: '/admin', label: 'Leads', icon: Users },
    { href: '/admin/health', label: 'Connection health', icon: Activity },
  ];

  return (
    <div className="flex min-h-screen">
      <aside className="flex w-60 shrink-0 flex-col border-e border-border bg-brand-dark text-brand-dark-foreground">
        <div className="flex items-center gap-2 px-5 py-5">
          <span className="flex h-8 w-8 items-center justify-center rounded-md bg-white/15 text-sm font-bold">
            O
          </span>
          <div className="leading-tight">
            <div className="text-sm font-semibold">Omnirent</div>
            <div className="text-xs opacity-70">Ops Console</div>
          </div>
        </div>

        <nav className="flex-1 px-3">
          <ul className="space-y-1 text-sm">
            {items.map((it) => (
              <li key={it.href}>
                <Link
                  href={it.href}
                  className="flex items-center gap-2.5 rounded-md px-3 py-2 opacity-80 hover:bg-white/10 hover:opacity-100"
                >
                  <it.icon className="h-4 w-4" />
                  {it.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="border-t border-white/10 p-3">
          <div className="mb-3 px-1">
            <LanguageSwitcher />
          </div>
          <SignOutButton />
        </div>
      </aside>

      <main className="flex-1 overflow-x-hidden bg-muted/20">
        <div className="mx-auto max-w-5xl px-6 py-8">{children}</div>
      </main>
    </div>
  );
}
