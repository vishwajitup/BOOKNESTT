import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';
import AppShell from '@/components/AppShell';
import BorrowClient from '@/components/BorrowClient';

export default async function BorrowPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');

  return (
    <AppShell user={user}>
      <BorrowClient user={user} />
    </AppShell>
  );
}
