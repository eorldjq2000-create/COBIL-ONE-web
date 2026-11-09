import type { User } from '@supabase/supabase-js';
import { getAccessSession, refreshAccessSession } from '@/lib/v2/auth';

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
      const current = await getAccessSession();
      if (!current || current.user_id !== user.id) {
        throw new Error('Session is unavailable');
      }
      return forceRefresh ? (await refreshAccessSession(current)).token : current.token;
    },
  };
}
