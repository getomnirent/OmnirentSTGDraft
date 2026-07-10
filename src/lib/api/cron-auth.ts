import { NextRequest } from 'next/server';
import { env } from '@/lib/env';

// Guards cron worker routes. Vercel Cron sends `Authorization: Bearer <CRON_SECRET>`.
export function isAuthorizedCron(req: NextRequest): boolean {
  const auth = req.headers.get('authorization');
  return auth === `Bearer ${env.cronSecret()}`;
}
