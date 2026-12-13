import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';
import AppShell from '@/components/AppShell';
import DonationsClient from '@/components/DonationsClient';

export default async function DonationsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; category?: string }>;
}) {
  const user = await getSessionUser();
  if (!user) redirect('/login');

  const sp = await searchParams;
  return (
    <AppShell user={user}>
      <DonationsClient
        user={user}
        initialTab={sp.tab === 'catalog' ? 'catalog' : 'donations'}
        initialCategory={sp.category || ''}
      />
    </AppShell>
  );
}
