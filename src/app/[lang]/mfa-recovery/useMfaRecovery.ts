"use client";

import { useEffect, useRef, useState } from 'react';
import { useLocalizedRouter } from '@/hooks/useLocalizedRouter';
import { useAuth } from '@/contexts/AuthContext';
import { getSupabaseClient } from '@/lib/v2/supabase';
import { isLocalInstallMode } from '@/lib/local/localMode';

export type MfaRecoveryStatus = 'verifying' | 'ready' | 'success' | 'unavailable' | 'error';

// 이메일 링크만으로 기존 TOTP를 제거하거나 새 인증기를 등록하지 않는다.
export function useMfaRecovery() {
  const router = useLocalizedRouter();
  const { currentUser, reloadProfile } = useAuth();
  const [status, setStatus] = useState<MfaRecoveryStatus>('verifying');
  const [factor, setFactor] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);
  const owner = useRef(currentUser?.id);
  owner.current = currentUser?.id;

  useEffect(() => {
    let active = true;
    setCode(''); setFactor(null); setFailed(false);
    window.history.replaceState(null, '', window.location.pathname);
    try { localStorage.removeItem('mfaRecoveryEmail'); } catch { /* 저장소 없이 진행 */ }
    if (!currentUser || isLocalInstallMode()) { setStatus('unavailable'); return; }
    setStatus('verifying');
    void getSupabaseClient().auth.mfa.listFactors().then(({ data, error }) => {
      if (!active) return;
      if (error) { setStatus('error'); return; }
      const verified = data.totp.find(item => item.status === 'verified');
      setFactor(verified?.id ?? null);
      setStatus(verified ? 'ready' : 'unavailable');
    }).catch(() => { if (active) setStatus('error'); });
    return () => { active = false; };
  }, [currentUser?.id]);

  async function handleVerify(event: React.FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    if (!factor || !/^\d{6}$/.test(code)) { setFailed(true); return; }
    const user_id = currentUser?.id;
    busy.current = true; setLoading(true); setFailed(false);
    try {
      const auth = getSupabaseClient().auth;
      const challenge = await auth.mfa.challenge({ factorId: factor });
      if (challenge.error || owner.current !== user_id) throw new Error('MFA_REQUIRED');
      const verification = await auth.mfa.verify({ factorId: factor, challengeId: challenge.data.id, code });
      if (verification.error || owner.current !== user_id) throw new Error('MFA_REQUIRED');
      const assurance = await auth.mfa.getAuthenticatorAssuranceLevel();
      if (assurance.error || assurance.data.currentLevel !== 'aal2' || owner.current !== user_id) throw new Error('MFA_REQUIRED');
      await reloadProfile();
      setCode(''); setStatus('success');
    } catch { setFailed(true); }
    finally { busy.current = false; setLoading(false); }
  }
  return { router, status, code, setCode, loading, failed, handleVerify };
}
