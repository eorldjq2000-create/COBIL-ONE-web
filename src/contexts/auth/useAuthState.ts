import { useCallback, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { getSupabaseClient } from '@/lib/v2/supabase';
import { invalidateV2Scope, v2Fetch } from '@/lib/v2/client';
import { meSchema, type MeProfile } from '@/lib/v2/profile';
import { compatibleUser, type CompatibleUser } from './compatibleUser';
import { fromMeProfile } from './fromMeProfile';
import type { AppUser } from './types';
import { clearSessionCookie } from '@/lib/v2/sessionCookie';
import { isPortalPagePath } from '@/lib/portal/portalRouteGuard.logic';
import { setRequestCompany } from '@/lib/v2/requestCompany';
import { z } from 'zod';

interface AuthState {
  session: Session | null; currentUser: CompatibleUser | null; appUser: AppUser | null;
  me: MeProfile | null; loading: boolean; error: Error | null;
}
const empty: AuthState = { session: null, currentUser: null, appUser: null, me: null, loading: true, error: null };
const companyKey = (uid: string) => `authCompany:${uid}`;
const sessionShape = z.object({ access_token: z.string().trim().min(1), user: z.object({ id: z.uuid() }) });

export function useAuthState() {
  const [state, setState] = useState<AuthState>(empty);
  const alive = useRef(false);
  const generation = useRef(0);
  const sessionRef = useRef<Session | null>(null);
  const controller = useRef<AbortController | null>(null);
  const selection = useRef<{ uid: string; companyId: string } | null>(null);

  const applySession = useCallback(async (session: Session | null, companyId?: string, preserve = false) => {
    const version = ++generation.current;
    controller.current?.abort();
    sessionRef.current = session;
    if (companyId || !preserve) setRequestCompany(null);
    if (!session || !sessionShape.safeParse(session).success) {
      invalidateV2Scope();
      setRequestCompany(null);
      selection.current = null;
      sessionRef.current = null;
      if (alive.current) setState({ ...empty, loading: false,
        error: session ? new Error('AUTH_SESSION_UNAVAILABLE') : null });
      return !session;
    }
    const request = new AbortController();
    const deadline = setTimeout(() => request.abort(), 15000);
    controller.current = request;
    const active = () => alive.current && generation.current === version && !request.signal.aborted;
    setState(previous => preserve && previous.me?.authUserId === session.user.id
      ? { ...previous, session, currentUser: compatibleUser(session.user) }
      : { ...empty, session, currentUser: compatibleUser(session.user) });
    try {
      if (companyId) selection.current = { uid: session.user.id, companyId };
      let selected = companyId ?? (selection.current?.uid === session.user.id ? selection.current.companyId : undefined);
      if (!selected) {
        try { selected = sessionStorage.getItem(companyKey(session.user.id)) ?? undefined; } catch { /* 저장소 없이 진행 */ }
      }
      const me = meSchema.parse(await v2Fetch('/api/v2/me', {
        companyId: selected, signal: request.signal, cache: 'no-store',
      }));
      if (me.authUserId !== session.user.id) throw new Error('Profile owner mismatch');
      if (!active()) return false;
      if (me.currentCompanyId) {
        selection.current = { uid: session.user.id, companyId: me.currentCompanyId };
        try { sessionStorage.setItem(companyKey(session.user.id), me.currentCompanyId); } catch { /* 메모리 상태 유지 */ }
      }
      setRequestCompany(me.profile ? { id: me.profile.company.id, code: me.profile.company.code } : null);
      setState({ session, currentUser: compatibleUser(session.user), appUser: fromMeProfile(session.user, me),
        me, loading: false, error: null });
      return true;
    } catch {
      if (generation.current === version) setRequestCompany(null);
      if (alive.current && generation.current === version) setState({ ...empty, session, currentUser: compatibleUser(session.user),
        loading: false, error: new Error('AUTH_PROFILE_UNAVAILABLE') });
      return false;
    } finally { clearTimeout(deadline); }
  }, []);

  useEffect(() => {
    alive.current = true;
    try { localStorage.removeItem('cachedAppUser'); } catch { /* 과거 개인정보 캐시를 재사용하지 않는다 */ }
    let unsubscribe = () => {};
    let eventVersion = 0;
    try {
      const auth = getSupabaseClient().auth;
      const { data } = auth.onAuthStateChange((event, session) => {
        eventVersion++;
        // SDK 인증 잠금이 해제된 뒤 /me에서 getSession을 호출한다.
        const version = eventVersion;
        if (!session || !sessionShape.safeParse(session).success) {
          const previousToken = sessionRef.current?.access_token;
          void applySession(session);
          if (event === 'SIGNED_OUT' && !isPortalPagePath(window.location.pathname)) void clearSessionCookie(previousToken).catch(() => {});
          return;
        }
        const preserve = sessionRef.current?.user.id === session.user.id;
        controller.current?.abort();
        generation.current++;
        setState(previous => preserve && previous.me?.authUserId === session.user.id
          ? { ...previous, session, currentUser: compatibleUser(session.user) }
          : { ...empty, session, currentUser: compatibleUser(session.user) });
        setTimeout(() => { if (alive.current && version === eventVersion) void applySession(session, undefined, preserve); }, 0);
      });
      unsubscribe = () => data.subscription.unsubscribe();
      const initialVersion = eventVersion;
      void auth.getSession().then(({ data: initial, error }) => {
        if (!alive.current || initialVersion !== eventVersion) return;
        if (error) throw error;
        return applySession(initial.session);
      }).catch(() => {
        if (alive.current && initialVersion === eventVersion) setState({ ...empty, loading: false, error: new Error('AUTH_SESSION_UNAVAILABLE') });
      });
    } catch {
      setState({ ...empty, loading: false, error: new Error('AUTH_SESSION_UNAVAILABLE') });
    }
    return () => { alive.current = false; generation.current++; controller.current?.abort(); unsubscribe(); };
  }, [applySession]);

  const reloadProfile = useCallback(async () => {
    const { data, error } = await getSupabaseClient().auth.getSession();
    if (error) throw error;
    if (state.error && data.session) {
      selection.current = null;
      try { sessionStorage.removeItem(companyKey(data.session.user.id)); } catch { /* 저장소 없이 재조회 */ }
    }
    if (!await applySession(data.session, undefined, true)) throw new Error('AUTH_PROFILE_UNAVAILABLE');
  }, [applySession, state.error]);
  const selectCompany = useCallback(async (companyId: string) => {
    if (!state.me?.companies.some(company => company.id === companyId)) throw new Error('Invalid company');
    invalidateV2Scope();
    if (!await applySession(sessionRef.current, companyId)) throw new Error('AUTH_PROFILE_UNAVAILABLE');
  }, [state.me, applySession]);
  return { ...state, reloadProfile, selectCompany };
}
