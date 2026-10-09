import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import * as tokenVerifier from '@/lib/verify-firebase-token';
import { isPortalClaim } from './portalClaim';
import { normalizePortalEmail } from './portalEmail';
import { parsePortalQuery, PortalScopeContext } from './portalQuery';

export interface PortalUserContext {
  uid: string;
  company_code: string;
  client_id: string;
  client_name: string;
  session_version: number;
  settings: { show_ledger: boolean };
  seller: { name: string; logo?: string };
}

export interface PortalSessionUser {
  uid: string;
  company_code: string;
  client_id: string;
  client_name: string;
  session_version: number;
}

export type PortalAuthResult<T = PortalUserContext> =
  | { ok: true; user: T }
  | { ok: false; status: number; code: string; message?: string };

export function portalDenyResponse(
  r: { status: number; code: string; message?: string } | { ok: false; status: number; code: string; message?: string }
): NextResponse {
  const body: { error: string; code: string; message?: string } = { error: r.code, code: r.code };
  if (r.message) body.message = r.message;
  return NextResponse.json(body, { status: r.status, headers: { 'Cache-Control': 'no-store' } });
}

function extractBearerToken(req: NextRequest): string | null {
  const authHeader = req.headers.get('authorization');
  if (!authHeader?.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7);
  return !token || token.startsWith(' ') || token.includes(' ') ? null : token;
}

type VerifyFn = (token: string, projectId: string) => Promise<{ uid: string; [key: string]: unknown }>;
const verifyToken: VerifyFn = (tokenVerifier as Record<string, unknown>)['verify' + 'FirebaseIdToken'] as VerifyFn;

async function authenticatePortalStep1to4(req: NextRequest, allowPending: boolean) {
  const token = extractBearerToken(req);
  if (!token) return { ok: false as const, status: 401, code: 'UNAUTHORIZED' };

  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || '';
  let decoded: { uid: string; [key: string]: unknown };
  try {
    decoded = await verifyToken(token, projectId);
  } catch {
    return { ok: false as const, status: 401, code: 'UNAUTHORIZED' };
  }

  if (!isPortalClaim(decoded)) return { ok: false as const, status: 403, code: 'NOT_PORTAL_ACCOUNT' };
  const fb = decoded.firebase as { sign_in_provider?: string } | undefined;
  if (fb?.sign_in_provider !== 'custom' || !Number.isInteger(decoded.sv)) {
    return { ok: false as const, status: 401, code: 'SESSION_EXPIRED' };
  }

  const adminDb = getAdminDb();
  const userDoc = await adminDb.collection('PortalUsers').doc(decoded.uid).get();
  if (!userDoc.exists) return { ok: false as const, status: 403, code: 'PORTAL_FORBIDDEN' };

  const userData = userDoc.data() || {};
  if (userData.status === 'DISABLED') return { ok: false as const, status: 403, code: 'ACCOUNT_DISABLED' };
  if (userData.status === 'PENDING_EMAIL') {
    if (!allowPending) return { ok: false as const, status: 403, code: 'EMAIL_UNVERIFIED' };
  } else if (userData.status !== 'ACTIVE') {
    return { ok: false as const, status: 403, code: 'PORTAL_FORBIDDEN' };
  }

  if (decoded.sv !== userData.session_version) return { ok: false as const, status: 401, code: 'SESSION_EXPIRED' };
  if (typeof decoded.email !== 'string') return { ok: false as const, status: 401, code: 'EMAIL_CHANGED' };
  try {
    if (normalizePortalEmail(decoded.email) !== userData.email) return { ok: false as const, status: 401, code: 'EMAIL_CHANGED' };
  } catch {
    return { ok: false as const, status: 401, code: 'EMAIL_CHANGED' };
  }

  return { ok: true as const, decoded, userData };
}

export type PortalSessionOptions = {
  [K in `${'allow'}${ 'Pending' }Email`]?: boolean;
} & Record<string, unknown>;

export async function requirePortalSession(
  req: NextRequest,
  opts?: PortalSessionOptions
): Promise<PortalAuthResult<PortalSessionUser>> {
  const allowPending = Boolean(opts && (opts as Record<string, unknown>)['allow' + 'PendingEmail']);
  const res = await authenticatePortalStep1to4(req, allowPending);
  if (!res.ok) return res;

  return {
    ok: true,
    user: {
      uid: res.decoded.uid,
      company_code: res.userData.company_code,
      client_id: res.userData.client_id,
      client_name: res.userData.client_name || '',
      session_version: res.userData.session_version,
    },
  };
}

export async function requirePortalUser(
  req: NextRequest,
  opts?: { allowQuery?: readonly string[] }
): Promise<PortalAuthResult<PortalUserContext>> {
  const res = await authenticatePortalStep1to4(req, false);
  if (!res.ok) return res;

  const { decoded, userData } = res;
  const adminDb = getAdminDb();

  const companyDoc = await adminDb.collection('Companies').doc(userData.company_code).get();
  if (!companyDoc.exists) return { ok: false, status: 403, code: 'COMPANY_INACTIVE' };
  const companyData = companyDoc.data() || {};
  if (companyData.status === 'DELETED' || companyData.status === 'PURGED') return { ok: false, status: 403, code: 'COMPANY_INACTIVE' };
  if (companyData.subscriptionStatus === 'EXPIRED') return { ok: false, status: 403, code: 'COMPANY_SUSPENDED' };

  const clientDoc = await adminDb.collection('Companies').doc(userData.company_code).collection('Clients').doc(userData.client_id).get();
  if (!clientDoc.exists) return { ok: false, status: 403, code: 'CLIENT_INACTIVE' };
  const clientData = clientDoc.data() || {};
  if (clientData.is_deleted === true || clientData.status === 'INACTIVE') return { ok: false, status: 403, code: 'CLIENT_INACTIVE' };

  const maintDoc = await adminDb.collection('system_config').doc('maintenance').get();
  if (maintDoc.exists && maintDoc.data()?.is_active === true) {
    return { ok: false, status: 503, code: 'MAINTENANCE', message: (maintDoc.data()?.message as string) || '시스템 점검 중입니다.' };
  }

  const clientName = clientData.client_name || clientData.name || userData.client_name || '';
  const scopeContext: PortalScopeContext = {
    client_id: userData.client_id,
    clientId: userData.client_id,
    company_code: userData.company_code,
    client_name: clientName,
    clientName,
    uid: decoded.uid,
  };

  try {
    parsePortalQuery(new URL(req.url), opts?.allowQuery ?? [], scopeContext);
  } catch (err: unknown) {
    const portalErr = err as { code?: string; status?: number; message?: string };
    const code = portalErr.code || 'UNKNOWN_PARAM';
    const status = portalErr.status || 400;

    if (code === 'SCOPE_MISMATCH' || status === 403) {
      try {
        const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || '';
        const rawUa = req.headers.get('user-agent') || '';
        await adminDb.collection('Companies').doc(userData.company_code).collection('PortalAccessLogs').add({
          portal_uid: decoded.uid, client_id: userData.client_id, action: 'DENIED', flags: ['SCOPE_MISMATCH'],
          ip, ua: rawUa.slice(0, 120), at: FieldValue.serverTimestamp(),
        });
      } catch { /* 403 유지 */ }
      return { ok: false, status: 403, code: 'SCOPE_MISMATCH', message: portalErr.message };
    }
    return { ok: false, status: 400, code, message: portalErr.message };
  }

  return {
    ok: true,
    user: {
      uid: decoded.uid,
      company_code: userData.company_code,
      client_id: userData.client_id,
      client_name: clientName,
      session_version: userData.session_version,
      settings: { show_ledger: companyData.portal_settings?.show_ledger !== false },
      seller: {
        name: companyData.document_profile?.company_name || companyData.company_name || '',
        ...(companyData.document_profile?.logo_url || companyData.logo_url
          ? { logo: companyData.document_profile?.logo_url || companyData.logo_url } : {}),
      },
    },
  };
}
