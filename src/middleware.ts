import { type NextRequest, NextResponse } from 'next/server';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import createIntlMiddleware from 'next-intl/middleware';
import { routing } from '@/i18n/routing';
import { env } from '@/lib/env';

const intlMiddleware = createIntlMiddleware(routing);

// Refreshes the Supabase session cookie on every request AND applies next-intl locale
// routing. Order matters: run intl first to resolve the locale-prefixed response, then
// attach refreshed auth cookies to it.
export async function middleware(request: NextRequest) {
  const response = intlMiddleware(request);

  // Dev-only mock mode: skip the Supabase session refresh (there is no real backend).
  if (process.env.DEV_MOCK === '1' && process.env.NODE_ENV !== 'production') {
    return response;
  }

  const supabase = createServerClient(env.supabaseUrl(), env.supabaseAnonKey(), {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });
  await supabase.auth.getUser();

  return response;
}

export const config = {
  // Skip static assets and API routes (API routes manage their own auth).
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico|.*\\..*).*)'],
};
