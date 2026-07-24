import { createAdminClient } from '@/lib/supabase/admin';
import { LeadActions } from '@/components/admin/lead-actions';

// Ops Console — Leads (Module 6). Founder reviews inbound signups and activates them
// (→ org + owner + set-password invite) or rejects them. Gated by the (admin) layout.
export const dynamic = 'force-dynamic';

const STATUS_STYLES: Record<string, string> = {
  new: 'bg-blue-100 text-blue-800',
  activated: 'bg-green-100 text-green-800',
  rejected: 'bg-gray-100 text-gray-600',
};

export default async function AdminLeadsPage() {
  const db = createAdminClient();
  const { data: leads } = await db
    .from('leads')
    .select('id, name, email, phone, company_name, approx_unit_count, status, created_at')
    .is('deleted_at', null)
    .order('created_at', { ascending: false });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Leads</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Inbound access requests. Activate to create the client&apos;s account and send a
          set-password invite.
        </p>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-background">
        <table className="w-full text-sm">
          <thead className="bg-muted/50">
            <tr>
              <th className="p-3 text-start font-medium">Name</th>
              <th className="p-3 text-start font-medium">Email</th>
              <th className="p-3 text-start font-medium">Company</th>
              <th className="p-3 text-start font-medium">Units</th>
              <th className="p-3 text-start font-medium">Status</th>
              <th className="p-3 text-start font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {(leads ?? []).map((l) => (
              <tr key={l.id} className="border-t border-border align-top">
                <td className="p-3">{l.name}</td>
                <td className="p-3">{l.email}</td>
                <td className="p-3">{l.company_name ?? '—'}</td>
                <td className="p-3">{l.approx_unit_count ?? '—'}</td>
                <td className="p-3">
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                      STATUS_STYLES[l.status] ?? 'bg-muted text-muted-foreground'
                    }`}
                  >
                    {l.status}
                  </span>
                </td>
                <td className="p-3">
                  <LeadActions id={l.id} status={l.status} />
                </td>
              </tr>
            ))}
            {(!leads || leads.length === 0) && (
              <tr>
                <td colSpan={6} className="p-6 text-center text-muted-foreground">
                  No leads yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
