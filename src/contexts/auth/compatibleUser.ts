import type { User } from '@supabase/supabase-js';
import { getSupabaseClient } from '@/lib/v2/supabase';

export type CompatibleUser = User & {
  uid: string;
  emailVerified: boolean;
  getIdToken: (forceRefresh?: boolean) => Promise<string>;
};

// v1 호출부 8곳의 메서드 형태를 유지하되 반환 토큰은 Supabase 세션에서만 가져온다.
export function compatibleUser(user: User): CompatibleUser {
  return {
    ...user, uid: user.id, emailVerified: Boolean(user.email_confirmed_at),
    async getIdToken(forceRefresh = false) {
      const auth = getSupabaseClient().auth;
      const result = forceRefresh ? await auth.refreshSession() : await auth.getSession();
      if (result.error || !result.data.session || result.data.session.user.id !== user.id) {
        throw new Error('Session is unavailable');
      }
      return result.data.session.access_token;
    },
  };
}
