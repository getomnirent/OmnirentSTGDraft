import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import type { ListingState } from '@/lib/domain/listing-state';

const STYLES: Record<ListingState, string> = {
  draft: 'bg-muted text-muted-foreground',
  ready: 'bg-blue-100 text-blue-800',
  connecting: 'bg-amber-100 text-amber-800',
  connected: 'bg-green-100 text-green-800',
  sync_error: 'bg-red-100 text-red-800',
  disconnected: 'bg-gray-100 text-gray-700',
};

export function StateBadge({ state }: { state: ListingState }) {
  const t = useTranslations('listings.state');
  return (
    <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', STYLES[state])}>
      {t(state)}
    </span>
  );
}
