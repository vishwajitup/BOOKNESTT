import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';
import AppShell from '@/components/AppShell';
import UsersClient from '@/components/UsersClient';

export default async function UsersPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  if (user.type !== 1) redirect('/');

  return (
    <AppShell user={user}>
      <UsersClient currentUserId={user.id} />
    </AppShell>
  );
}
