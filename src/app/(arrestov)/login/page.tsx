import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthForm } from '@/components/auth/AuthForm';
import { SavedAccounts } from '@/components/SavedAccounts';
import { getCurrentUser, getSavedAccounts } from '@/lib/auth';

export const metadata: Metadata = { title: 'Вход' };

type Search = Promise<{ next?: string; add?: string; mode?: string }>;

export default async function LoginPage({ searchParams }: { searchParams: Search }) {
  const { next, add, mode } = await searchParams;
  const me = await getCurrentUser();
  const adding = add === '1' && !!me;
  const goTo = typeof next === 'string' && next.startsWith('/') && !next.startsWith('//') && !next.includes('\\') ? next : '/';
  if (me && !adding) redirect(goTo);
  const saved = me ? [] : await getSavedAccounts();

  return (
    <div className="auth auth-stack">
      {saved.length > 0 && (
        <section className="panel panel--pad" aria-labelledby="saved-title" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <h2 id="saved-title" className="h-card">Сохранённые аккаунты</h2>
            <p className="small muted" style={{ marginTop: 4 }}>На этом устройстве — вход без пароля.</p>
          </div>
          <SavedAccounts accounts={saved} next={goTo} />
        </section>
      )}
      <AuthForm next={goTo} addingTo={adding ? me!.nick : null} initialMode={mode === 'register' ? 'register' : 'login'} />
    </div>
  );
}
