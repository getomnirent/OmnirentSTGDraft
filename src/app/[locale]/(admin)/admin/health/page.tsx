import { createAdminClient } from '@/lib/supabase/admin';

// Ops Console — Connection health (Module 6). Cross-org view of listing sync state so the
// founder can spot sync_error listings. Gated by the (admin) layout.
export const dynamic = 'force-dynamic';

export default async function AdminHealthPage() {
  const db = createAdminClient();
  const { data: health } = await db
    .from('listings')
    .select('id, internal_title, state, last_sync_at, last_sync_error, organizations(name)')
    .is('deleted_at', null)
    .order('state');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Connection health</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Channel sync state across all organizations.
        </p>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-background">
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
            {(!health || health.length === 0) && (
              <tr>
                <td colSpan={5} className="p-6 text-center text-muted-foreground">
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
