import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';
import AppShell from '@/components/AppShell';
import DonorsClient from '@/components/DonorsClient';

export default async function DonorsPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  if (user.type > 2) redirect('/');

  return (
    <AppShell user={user}>
      <DonorsClient user={user} />
    </AppShell>
  );
}
