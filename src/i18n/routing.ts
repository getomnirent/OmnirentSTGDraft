import { defineRouting } from 'next-intl/routing';
import { createNavigation } from 'next-intl/navigation';

// MVP.md §12: Arabic (MSA, RTL) + English. Language persisted per user (see setUserLocale).
export const routing = defineRouting({
  locales: ['en', 'ar'],
  defaultLocale: 'en',
  localePrefix: 'as-needed',
});

export type Locale = (typeof routing.locales)[number];

export const localeDirection: Record<Locale, 'ltr' | 'rtl'> = {
  en: 'ltr',
  ar: 'rtl',
};

export const { Link, redirect, usePathname, useRouter, getPathname } =
  createNavigation(routing);
