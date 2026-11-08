"use client";

import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { usePathname } from 'next/navigation';
import { useLanguage } from '@/contexts/LanguageContext';
import { signOut } from '@/lib/v2/auth';
import type { MeProfile } from '@/lib/v2/profile';
import { AppUser, RankWeight } from './auth/types';
import type { RankType, UserPermissions } from './auth/types';
import type { CompatibleUser } from './auth/compatibleUser';
import { useAuthState } from './auth/useAuthState';
import { useRouteProtection } from './auth/useRouteProtection';
import { isPublicPage } from './auth/routePolicy';
import { MfaVerification } from '@/components/auth/MfaVerification';
import { AuthSessionControls } from '@/components/auth/AuthSessionControls';
import { LegacyMigrationNotice } from '@/components/auth/LegacyMigrationNotice';

export type { RankType, UserPermissions, AppUser };
export { RankWeight };

interface AuthContextType {
  currentUser: CompatibleUser | null; appUser: AppUser | null; session: Session | null;
  me: MeProfile | null; loading: boolean; isLoading: boolean; error: Error | null;
  currentViewBranchId: string | null; setCurrentViewBranchId: (branchId: string | null) => void;
  reloadProfile: () => Promise<void>; selectCompany: (companyId: string) => Promise<void>;
}
const AuthContext = createContext<AuthContextType>({
  currentUser: null, appUser: null, session: null, me: null, loading: true, isLoading: true,
  error: null, currentViewBranchId: null, setCurrentViewBranchId: () => {},
  reloadProfile: async () => {}, selectCompany: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const state = useAuthState();
  const pathname = usePathname();
  const { t } = useLanguage();
  const [forcedMfaFor, setForcedMfaFor] = useState<string | null>(null);
  useEffect(() => {
    const requireMfa = () => setForcedMfaFor(state.currentUser?.id ?? null);
    window.addEventListener('cobil:mfa-required', requireMfa);
    window.addEventListener('cobil:mfa-enroll-required', requireMfa);
    return () => {
      window.removeEventListener('cobil:mfa-required', requireMfa);
      window.removeEventListener('cobil:mfa-enroll-required', requireMfa);
    };
  }, [state.currentUser?.id]);
  const [view, setView] = useState<{ company: string | null; branch: string | null }>({ company: null, branch: null });
  const company = state.me?.currentCompanyId ?? null;
  const branches = state.appUser?.allowed_branch_uids ?? [];
  const fallback = state.appUser?.branch_isolation ? state.appUser.branch_uid ?? branches[0] ?? null : null;
  const currentViewBranchId = view.company === company && (view.branch === null || branches.includes(view.branch))
    ? (state.appUser?.branch_isolation && !view.branch ? fallback : view.branch) : fallback;
  useRouteProtection(state.currentUser, state.appUser, state.loading, state.error);
  const value = useMemo(() => ({
    ...state, isLoading: state.loading, currentViewBranchId,
    setCurrentViewBranchId: (branchId: string | null) => {
      const branch = !branchId || ['HQ', 'ALL', '본사'].includes(branchId) ? null : branchId;
      if (branch !== null && !branches.includes(branch)) return;
      if (branch === null && state.appUser?.branch_isolation) return;
      setView({ company, branch });
    },
  }), [state, currentViewBranchId, branches, company]);
  const publicPage = isPublicPage(pathname);
  const loginPage = /\/(login)$/.test(pathname ?? '');
  const needsMfa = state.session && state.me &&
    state.me.aal !== 'aal2' && (state.me.requiresMfa || state.appUser?.mfa_enabled || forcedMfaFor === state.currentUser?.id);
  let content: React.ReactNode = children;
  if ((!publicPage || loginPage) && state.error) {
    content = <div role="alert" className="p-8 text-center space-y-4">
      <p>{t('auth.profileError')}</p>
      <button type="button" className="p-3 rounded border hover:bg-neutral-100 focus-visible:ring-2" onClick={() => { void state.reloadProfile().catch(() => {}); }}>{t('auth.retry')}</button>
      <button type="button" className="p-3 rounded border hover:bg-neutral-100 focus-visible:ring-2" onClick={() => { void signOut().catch(() => {}); }}>{t('auth.signOut')}</button>
    </div>;
  } else if ((!publicPage || loginPage) && state.loading) {
    content = <p role="status" aria-live="polite" className="p-8 text-center">{t('auth.loading')}</p>;
  } else if (state.appUser?.is_blocked && !publicPage) {
    content = <div role="alert" className="p-8 text-center"><p>{t('auth.blocked')}</p><AuthSessionControls /></div>;
  } else if (needsMfa && (!publicPage || loginPage)) {
    content = <main className="min-h-screen grid place-items-center p-4"><MfaVerification onVerified={state.reloadProfile} /></main>;
  } else if (!publicPage && (!state.currentUser || (!state.appUser && !pathname?.endsWith('/join-company')))) {
    content = <p role="status" className="p-8 text-center">{t('auth.loading')}</p>;
  } else if (!publicPage && state.currentUser) {
    content = <><AuthSessionControls /><LegacyMigrationNotice />{children}</>;
  }
  return <AuthContext.Provider value={value}>{content}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
