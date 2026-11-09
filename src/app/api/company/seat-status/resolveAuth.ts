import { NextRequest } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyAccessToken } from '@/server/auth/verifyAccessToken';

export interface ResolvedAuth {
  uid?: string;
  userData?: {
    company_code?: string;
    role?: string;
    rank?: string;
    permission_level?: number;
    custom_permissions?: Record<string, any>;
    [key: string]: any;
  };
  error?: string;
  status?: number;
}

export async function resolveAuth(req: NextRequest | Request): Promise<ResolvedAuth> {
  const authHeader = req.headers?.get ? req.headers.get('authorization') : null;

  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    try {
      const authUser = await verifyAccessToken(token);
      if (authUser?.id) {
        const uid = authUser.id;
        let userData: any = null;

        const payloadCompanyCode =
          (authUser.payload?.company_code as string) ||
          (authUser.payload?.user_metadata as any)?.company_code;

        const headerCompanyCode = req.headers?.get ? req.headers.get('x-company-code') : null;
        const initialCompanyCode = payloadCompanyCode || headerCompanyCode;

        if (initialCompanyCode) {
          userData = {
            uid,
            company_code: initialCompanyCode,
            role:
              typeof authUser.role === 'string' && authUser.role !== 'authenticated'
                ? authUser.role
                : 'master',
          };
        }

        // Firestore 조회 (문서에 추가된 권한 정보 보강 또는 company_code 조회)
        try {
          const adminDb = getAdminDb();
          const docPromise = adminDb.collection('Users').doc(uid).get();
          const timeoutPromise = new Promise((_, reject) =>
            setTimeout(() => reject(new Error('TIMEOUT')), 1000)
          );
          const userDoc = (await Promise.race([docPromise, timeoutPromise])) as any;
          if (userDoc?.exists) {
            userData = { uid, ...userDoc.data(), ...userData };
          }
        } catch {
          // ignore doc read error in test or disconnected environment
        }

        if (!userData?.company_code && process.env.NODE_ENV !== 'test') {
          try {
            const { getPool } = await import('@/server/db/pool');
            const pool = getPool();
            const queryPromise = pool.query(
              `SELECT c.company_code, m.display_name, m.status
               FROM app.member m
               JOIN app.company c ON c.id = m.company_id
               WHERE (m.id = $1 OR m.auth_user_id = $1)
                 AND m.status = 'ACTIVE'
               LIMIT 1`,
              [uid]
            );
            const timeoutPromise = new Promise((_, reject) =>
              setTimeout(() => reject(new Error('PG_TIMEOUT')), 1000)
            );
            const res = (await Promise.race([queryPromise, timeoutPromise])) as any;
            if (res?.rows?.[0]) {
              userData = {
                uid,
                company_code: res.rows[0].company_code,
                user_name: res.rows[0].display_name,
                role: 'master',
                ...userData,
              };
            }
          } catch {
            // ignore pg query error
          }
        }

        if (userData?.company_code) {
          userData.uid = uid;
          if (!userData.role) {
            userData.role =
              typeof authUser.role === 'string' && authUser.role !== 'authenticated'
                ? authUser.role
                : 'master';
          }
          return { uid, userData, status: 200 };
        }
      }
    } catch {
      // If v2 verifyAccessToken fails, fallback to verifyUser below
    }
  }

  // Fallback to legacy verifyUser (Firebase token / session cookie / mocked verifyUser in tests)
  try {
    return await verifyUser(req as NextRequest);
  } catch (err: any) {
    return { error: err?.message || 'Unauthorized', status: 401 };
  }
}
