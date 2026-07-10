import { redirect } from 'next/navigation';
import { getSession } from '@/lib/api/session';
import { createAdminClient } from '@/lib/supabase/admin';

// Admin Console (Module 6), founder-only. Three surfaces: leads, users, connection health.
// Actions (activate/reject/resend/reset/retry) POST to the /api/admin/* routes.
export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const session = await getSession();
  if (!session?.isAdmin) redirect('/');

  const db = createAdminClient();
  const [{ data: leads }, { data: health }] = await Promise.all([
    db.from('leads').select('*').is('deleted_at', null).order('created_at', { ascending: false }),
    db
      .from('listings')
      .select('id, internal_title, state, last_sync_at, last_sync_error, organizations(name)')
      .is('deleted_at', null)
      .order('state'),
  ]);

  return (
    <div className="space-y-10">
      <section className="space-y-4">
        <h2 className="text-xl font-semibold">Leads</h2>
        <div className="overflow-hidden rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="p-3 text-start font-medium">Name</th>
                <th className="p-3 text-start font-medium">Email</th>
                <th className="p-3 text-start font-medium">Units</th>
                <th className="p-3 text-start font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {(leads ?? []).map((l) => (
                <tr key={l.id} className="border-t border-border">
                  <td className="p-3">{l.name}</td>
                  <td className="p-3">{l.email}</td>
                  <td className="p-3">{l.approx_unit_count ?? '—'}</td>
                  <td className="p-3">{l.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-semibold">Connection health</h2>
        <div className="overflow-hidden rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="p-3 text-start font-medium">Org</th>
                <th className="p-3 text-start font-medium">Listing</th>
                <th className="p-3 text-start font-medium">State</th>
                <th className="p-3 text-start font-medium">Last sync</th>
                <th className="p-3 text-start font-medium">Error</th>
              </tr>
            </thead>
            <tbody>
              {(health ?? []).map((l) => (
                <tr key={l.id} className="border-t border-border">
                  <td className="p-3">{(l.organizations as { name?: string })?.name ?? '—'}</td>
                  <td className="p-3">{l.internal_title}</td>
                  <td className="p-3">{l.state}</td>
                  <td className="p-3">{l.last_sync_at ?? '—'}</td>
                  <td className="p-3 text-red-700">{l.last_sync_error ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
