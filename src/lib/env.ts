// Centralized, validated environment access. Server-only secrets are never read in
// client components — importing this in a client bundle for a server-only key throws.

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required env var: ${name}`);
  return v;
}

function optional(name: string, fallback = ''): string {
  return process.env[name] ?? fallback;
}

export const env = {
  supabaseUrl: () => required('NEXT_PUBLIC_SUPABASE_URL'),
  supabaseAnonKey: () => required('NEXT_PUBLIC_SUPABASE_ANON_KEY'),
  supabaseServiceRoleKey: () => required('SUPABASE_SERVICE_ROLE_KEY'),

  channexBaseUrl: () => optional('CHANNEX_BASE_URL', 'https://staging.channex.io/api/v1'),
  channexApiKey: () => required('CHANNEX_API_KEY'),
  channexWebhookSecret: () => optional('CHANNEX_WEBHOOK_SECRET'),

  cronSecret: () => required('CRON_SECRET'),

  resendApiKey: () => optional('RESEND_API_KEY'),
  emailFrom: () => optional('EMAIL_FROM', 'Omnirent <noreply@getomnirent.com>'),

  appUrl: () => optional('NEXT_PUBLIC_APP_URL', 'http://localhost:3000'),
};

export const BUSINESS_TIMEZONE = 'Africa/Cairo'; // MVP.md §3.4
