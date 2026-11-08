'use client';

import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { signOut } from '@/lib/v2/auth';

export function AuthSessionControls() {
  const { me, selectCompany } = useAuth();
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function logout() {
    setBusy(true); setFailed(false);
    try { await signOut(); } catch { setFailed(true); }
    finally { setBusy(false); }
  }
  return <div className="flex flex-wrap justify-end items-center gap-3 px-4 py-2 text-sm">
    {(me?.companies.length ?? 0) > 1 && <label className="flex gap-2 items-center">
      <span>{t('auth.company')}</span>
      <select name="auth-company" value={me?.currentCompanyId ?? ''} disabled={busy}
        className="rounded border p-2 bg-white text-neutral-900 dark:bg-neutral-900 dark:text-white focus-visible:ring-2"
        onChange={async event => {
          const id = event.target.value;
          setBusy(true); setFailed(false);
          try { await selectCompany(id); } catch { setFailed(true); }
          finally { setBusy(false); }
        }}>
        {me?.companies.map(company => <option key={company.id} value={company.id}>{company.name}</option>)}
      </select>
    </label>}
    <button data-testid="supabase-signout" type="button" disabled={busy} onClick={() => { void logout(); }}
      className="rounded border px-3 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 focus-visible:ring-2 disabled:opacity-50">
      {t('auth.signOut')}
    </button>
    {failed && <p role="alert">{t('auth.sessionActionError')}</p>}
  </div>;
}
