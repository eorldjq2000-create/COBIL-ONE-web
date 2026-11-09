'use client';

import { useRef, useState } from 'react';
import { signInOperator } from '../../lib/auth/operatorClient';
import { t } from '../../contexts/authHelpers';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);
  return <main className="min-h-dvh grid place-items-center p-4 break-keep">
    <form className="w-full max-w-md space-y-4 rounded-2xl border bg-white p-6 dark:bg-neutral-900" aria-busy={busy}
      onKeyDown={(event) => { if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault(); }}
      onSubmit={async (event) => {
        event.preventDefault();
        if (inFlight.current) return;
        inFlight.current = true;
        setBusy(true);
        setError(false);
        try { await signInOperator(email.trim(), password); setPassword(''); }
        catch { setError(true); inputRef.current?.focus(); }
        finally { inFlight.current = false; setBusy(false); }
      }}>
      <h1 className="text-2xl font-bold">{t('로그인')}</h1>
      <label htmlFor="operator-email" className="block">{t('이메일')}</label>
      <input ref={inputRef} id="operator-email" name="email" type="email" autoComplete="username" spellCheck={false} required value={email}
        onChange={(event) => setEmail(event.target.value)} aria-invalid={error} aria-describedby={error ? 'login-error' : undefined}
        className="min-h-11 w-full rounded border hover:bg-neutral-100 dark:hover:bg-neutral-800 px-3 text-base focus-visible:ring-2" />
      <label htmlFor="operator-password" className="block">{t('비밀번호')}</label>
      <input id="operator-password" name="password" type="password" autoComplete="current-password" required value={password}
        onChange={(event) => setPassword(event.target.value)} aria-invalid={error} aria-describedby={error ? 'login-error' : undefined}
        className="min-h-11 w-full rounded border hover:bg-neutral-100 dark:hover:bg-neutral-800 px-3 text-base focus-visible:ring-2" />
      {error && <p id="login-error" role="alert">{t('로그인에 실패했습니다. 계정 정보와 연결 상태를 확인해 주세요.')}</p>}
      <button disabled={busy} className="min-h-11 w-full rounded bg-blue-700 hover:bg-blue-800 px-4 text-white focus-visible:ring-2 disabled:opacity-50" type="submit">
        {busy ? t('로그인 중…') : t('로그인')}
      </button>
    </form>
  </main>;
}
