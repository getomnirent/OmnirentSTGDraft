import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    // Serverless cron routes need node runtime for the Channex client + Supabase service role.
    serverComponentsExternalPackages: ['@supabase/supabase-js'],
  },
};

export default withNextIntl(nextConfig);
