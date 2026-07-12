import { getTranslations } from 'next-intl/server';
import { createClient } from '@/lib/supabase/server';
import { StateBadge } from '@/components/state-badge';
import { NewListingForm } from '@/components/new-listing-form';
import { formatMinor } from '@/lib/utils';
import type { ListingState } from '@/lib/domain/listing-state';

// Listings list (Module 2). Create/edit/connect wired to the API routes; this is the
// read surface. Create flow and edit forms are client components layered on top.
export const dynamic = 'force-dynamic';

export default async function ListingsPage() {
  const t = await getTranslations('listings');
  const db = createClient();
  const { data: listings } = await db
    .from('listings')
    .select('id, internal_title, currency, default_rate_minor, state, last_sync_error')
    .is('deleted_at', null)
    .order('created_at', { ascending: false });

  return (
    <div className="space-y-6">
      {/* Page header: title left, create action right (mockup listings screen).
          NewListingForm self-collapses to a "+ New listing" button; when opened it
          expands into the inline form below the header. */}
      <div className="flex items-start justify-between gap-4">
        <h1 className="text-2xl font-semibold">{t('title')}</h1>
      </div>

      <NewListingForm />

      <div className="overflow-hidden rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-start">
            <tr>
              <th className="p-3 text-start font-medium">Title</th>
              <th className="p-3 text-start font-medium">{t('defaultRate')}</th>
              <th className="p-3 text-start font-medium">State</th>
            </tr>
          </thead>
          <tbody>
            {(listings ?? []).map((l) => (
              <tr key={l.id} className="border-t border-border">
                <td className="p-3">{l.internal_title}</td>
                <td className="p-3">{formatMinor(l.default_rate_minor, l.currency)}</td>
                <td className="p-3">
                  <StateBadge state={l.state as ListingState} />
                  {l.state === 'sync_error' && l.last_sync_error && (
                    <p className="mt-1 text-xs text-red-700">{l.last_sync_error}</p>
                  )}
                </td>
              </tr>
            ))}
            {(!listings || listings.length === 0) && (
              <tr>
                <td colSpan={3} className="p-6 text-center text-muted-foreground">
                  No listings yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
