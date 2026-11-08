'use client';

import { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { AdminMfaGate } from '../components/auth/AdminMfaGate';
import LoginPage from '../app/login/page';
import type { AuthContextType } from './authTypes';
import { buildAppUser } from './authHelpers';
import { AuthLoadingScreen, AuthBlockedScreen } from './AuthStatusScreens';
import { getOperatorProfile, invalidateOperatorRequests, logoutOperator, operatorRequest, OperatorClientError, subscribeOperator, type OperatorProfile, type OperatorCompany } from '../lib/auth/operatorClient';

export * from './authTypes';
const AuthContext = createContext<AuthContextType>({ currentUser: null, appUser: null, loading: true });

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [operator, setOperator] = useState<OperatorProfile | null>(null);
  const [company, setCompany] = useState<OperatorCompany | null>(null);
  const [loading, setLoading] = useState(true);
  const [blocked, setBlocked] = useState(false);
  const [epoch, setEpoch] = useState(0);
  const generation = useRef(0);
  const selection = useRef(0);
  const operatorId = useRef<string | null>(null);
  const router = useRouter();
  const pathname = usePathname();

  const clearCompany = useCallback(() => {
    selection.current++;
    invalidateOperatorRequests();
    setCompany(null);
    setEpoch((value) => value + 1);
  }, []);
  const refreshOperator = useCallback(async () => {
    const current = ++generation.current;
    setLoading(true);
    try {
      const profile = await getOperatorProfile();
      if (current !== generation.current) return;
      if (operatorId.current !== profile.authUserId || !profile.operatorMfaOk) clearCompany();
      operatorId.current = profile.authUserId;
      setOperator(profile);
      setBlocked(false);
      if (!profile.operatorMfaOk) setCompany(null);
    } catch (error) {
      if (current !== generation.current || (error as Error).name === 'AbortError') return;
      setOperator(null);
      operatorId.current = null;
      clearCompany();
      setBlocked(!(error instanceof OperatorClientError && error.status === 401));
    } finally { if (current === generation.current) setLoading(false); }
  }, [clearCompany]);

  useEffect(() => {
    void refreshOperator();
    const unsubscribe = subscribeOperator(() => { void refreshOperator(); });
    const logout = () => {
      generation.current++;
      selection.current++;
      setOperator(null);
      operatorId.current = null;
      setCompany(null);
      setLoading(false);
      setBlocked(false);
      setEpoch((value) => value + 1);
    };
    const focus = () => { void refreshOperator(); };
    window.addEventListener('operator-logout', logout);
    window.addEventListener('focus', focus);
    const timer = window.setInterval(focus, 60000);
    return () => {
      generation.current++;
      selection.current++;
      unsubscribe();
      window.removeEventListener('operator-logout', logout);
      window.removeEventListener('focus', focus);
      window.clearInterval(timer);
    };
  }, [refreshOperator]);

  useEffect(() => {
    if (!loading && !operator && !blocked && pathname !== '/login') router.replace('/login');
    if (!loading && operator && pathname === '/login') router.replace('/');
  }, [operator, loading, blocked, pathname, router]);

  const selectCompany = async (companyId: string) => {
    clearCompany();
    const attempt = selection.current;
    if (!operator?.operatorMfaOk) throw new OperatorClientError(403, 'MFA_REQUIRED');
    const result = await operatorRequest(`/api/v2/operator/context?companyId=${encodeURIComponent(companyId)}`);
    if (attempt !== selection.current) return;
    const row = result.company;
    if (row?.id?.toLowerCase() !== companyId.toLowerCase() || !['code', 'name', 'status'].every((key) => typeof row[key] === 'string')) throw new OperatorClientError(503, 'AUTH_UNAVAILABLE');
    setCompany({ id: row.id, code: row.code, name: row.name, status: row.status });
  };
  const currentUser = operator ? {
    uid: operator.authUserId, email: null,
    // Firebase 호출부에 Supabase 자격증명을 건네지 않는다. AD-U/R 전환이 필요한 호출이다.
    getIdToken: async () => { throw new OperatorClientError(501, 'LEGACY_AUTH_UNSUPPORTED'); },
  } : null;
  const appUser = operator ? buildAppUser(operator, company) : null;
  return <AuthContext.Provider value={{ currentUser, appUser, loading, operator, company, refreshOperator, selectCompany, clearCompany }}>
    {loading ? <AuthLoadingScreen /> : blocked ? <AuthBlockedScreen onRetry={refreshOperator} onLogout={() => { void logoutOperator().catch(() => {}); }} /> :
      !operator ? <LoginPage /> : <AdminMfaGate key={operator.authUserId}><div key={epoch}>{children}</div></AdminMfaGate>}
  </AuthContext.Provider>;
}
export const useAuth = () => useContext(AuthContext);
