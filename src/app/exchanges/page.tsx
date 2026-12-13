import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';
import AppShell from '@/components/AppShell';
import ExchangesClient from '@/components/ExchangesClient';

export default async function ExchangesPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');

  return (
    <AppShell user={user}>
      <ExchangesClient user={user} />
    </AppShell>
  );
}
