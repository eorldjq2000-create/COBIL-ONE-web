import crypto from 'crypto';
import { adminDb, getAdminApp } from '@/lib/firebase-admin';
import { getAuth } from 'firebase-admin/auth';
import type { AdminSession } from '@/lib/auth/verifyAdmin';
import { isStepUpFresh } from '@/lib/auth/stepUp';
import { verifyAdminMfaAttempt } from '@/lib/auth/adminMfaStore';
import {
  StartImpersonationInput,
  ImpersonationSessionSummary,
} from './impersonationTypes';

export function hashGrantCode(code: string): string {
  return crypto.createHash('sha256').update(code.trim()).digest('hex');
}

export async function startImpersonationSession(
  input: StartImpersonationInput,
  adminSession: AdminSession
) {
  const { company_code, code, mfa_code } = input;
  const nowMs = Date.now();
  const hasFreshStepUp = isStepUpFresh(adminSession, nowMs);

  if (!hasFreshStepUp) {
    if (!mfa_code) {
      throw new Error('MFA_REQUIRED: Impersonation requires MFA re-verification.');
    }
    const mfaRes = await verifyAdminMfaAttempt(adminSession.uid, mfa_code, nowMs);
    if (mfaRes.outcome !== 'success') {
      throw new Error(`MFA_FAILED: MFA verification ${mfaRes.outcome}.`);
    }
  }

  const codeHash = hashGrantCode(code);
  const grantsSnap = await adminDb
    .collection('ImpersonationGrants')
    .where('company_code', '==', company_code)
    .where('status', '==', 'OPEN')
    .get();

  let matchedGrant: FirebaseFirestore.DocumentSnapshot | null = null;
  for (const doc of grantsSnap.docs) {
    const data = doc.data();
    if (data.code_hash === codeHash) {
      matchedGrant = doc;
      break;
    }
  }

  if (!matchedGrant) {
    throw new Error('INVALID_GRANT_CODE: Valid open grant code not found.');
  }

  const grantData = matchedGrant.data() || {};
  const expMillis = grantData.expires_at?.toDate
    ? grantData.expires_at.toDate().getTime()
    : new Date(grantData.expires_at).getTime();

  if (expMillis <= nowMs) {
    await matchedGrant.ref.update({ status: 'EXPIRED' });
    throw new Error('GRANT_EXPIRED: Grant code has expired.');
  }

  const maxMinutes = Math.min(Math.max(Number(grantData.max_minutes) || 30, 10), 120);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + maxMinutes * 60 * 1000);

  await matchedGrant.ref.update({
    status: 'USED',
    used_at: now,
    used_by_admin: adminSession.uid,
  });

  const sessionRef = adminDb.collection('ImpersonationSessions').doc();
  const sid = sessionRef.id;
  const targetUid = String(grantData.granted_by || '');
  const impUid = `imp_${sid}`;

  await sessionRef.set({
    sid,
    grant_id: matchedGrant.id,
    company_code,
    admin_uid: adminSession.uid,
    target_uid: targetUid,
    started_at: now,
    expires_at: expiresAt,
    status: 'ACTIVE',
  });

  const customToken = await getAuth(getAdminApp()).createCustomToken(impUid, {
    imp: true,
    cc: company_code,
    admin: adminSession.uid,
    sid,
    target_uid: targetUid,
  });

  return {
    ok: true,
    session: {
      sid,
      company_code,
      admin_uid: adminSession.uid,
      target_uid: targetUid,
      started_at: now.toISOString(),
      expires_at: expiresAt.toISOString(),
      status: 'ACTIVE' as const,
    },
    custom_token: customToken,
  };
}

export async function endImpersonationSession(sid: string, adminSession: AdminSession) {
  const sessionRef = adminDb.collection('ImpersonationSessions').doc(sid);
  const snap = await sessionRef.get();
  if (!snap.exists) {
    throw new Error('SESSION_NOT_FOUND: Session does not exist.');
  }

  const data = snap.data() || {};
  if (data.status !== 'ACTIVE') {
    return { ok: true, already_ended: true };
  }

  await sessionRef.update({
    status: 'ENDED',
    ended_at: new Date(),
    ended_by: 'ADMIN',
    ended_by_admin: adminSession.uid,
  });

  const impUid = `imp_${sid}`;
  try {
    const auth = getAuth(getAdminApp());
    try {
      await auth.revokeRefreshTokens(impUid);
    } catch (revokeErr) {
      console.warn(`Failed to revoke refresh tokens for ${impUid}:`, revokeErr);
    }
    try {
      await auth.deleteUser(impUid);
    } catch {
      // 없으면 무시
    }
  } catch (err) {
    console.warn(`Auth cleanup failed for ${impUid}:`, err);
  }

  return { ok: true };
}

export async function listImpersonationSessions(
  company_code: string
): Promise<ImpersonationSessionSummary[]> {
  const snap = await adminDb
    .collection('ImpersonationSessions')
    .where('company_code', '==', company_code)
    .orderBy('started_at', 'desc')
    .limit(20)
    .get();

  return snap.docs.map((d) => {
    const data = d.data();
    return {
      sid: d.id,
      company_code: data.company_code,
      admin_uid: data.admin_uid,
      target_uid: data.target_uid,
      started_at: data.started_at?.toDate ? data.started_at.toDate().toISOString() : String(data.started_at),
      expires_at: data.expires_at?.toDate ? data.expires_at.toDate().toISOString() : String(data.expires_at),
      status: data.status,
      ended_at: data.ended_at?.toDate ? data.ended_at.toDate().toISOString() : data.ended_at ? String(data.ended_at) : undefined,
      ended_by: data.ended_by,
    };
  });
}
