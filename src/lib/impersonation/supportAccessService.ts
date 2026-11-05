import crypto from 'crypto';
import { getAuth } from 'firebase-admin/auth';
import { adminApp } from '../firebase-admin';
import {
  IMPERSONATION_GRANTS_COLLECTION,
  IMPERSONATION_SESSIONS_COLLECTION,
} from './impersonationPolicy';
import {
  ImpersonationGrantDoc,
  ImpersonationSessionDoc,
} from './impersonationTypes';

export function hashGrantCode(code: string): string {
  return crypto.createHash('sha256').update(code.trim()).digest('hex');
}

export function generate6DigitCode(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

export async function issueSupportGrant(
  db: FirebaseFirestore.Firestore,
  company_code: string,
  grantedByUid: string,
  maxMinutesInput?: number
) {
  const allowed = [30, 60, 120];
  const maxMinutes = allowed.includes(Number(maxMinutesInput)) ? Number(maxMinutesInput) : 30;
  const code = generate6DigitCode();
  const codeHash = hashGrantCode(code);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);

  const openGrants = await db
    .collection(IMPERSONATION_GRANTS_COLLECTION)
    .where('company_code', '==', company_code)
    .where('status', '==', 'OPEN')
    .get();

  const batch = db.batch();
  openGrants.forEach((d) => {
    batch.update(d.ref, { status: 'REVOKED', revoked_at: now, revoked_by: grantedByUid });
  });

  const newRef = db.collection(IMPERSONATION_GRANTS_COLLECTION).doc();
  const grantData: ImpersonationGrantDoc = {
    company_code,
    granted_by: grantedByUid,
    code_hash: codeHash,
    expires_at: expiresAt,
    max_minutes: maxMinutes,
    status: 'OPEN',
    created_at: now,
  };
  batch.set(newRef, grantData);
  await batch.commit();

  return { grant_id: newRef.id, code, expires_at: expiresAt.toISOString(), max_minutes: maxMinutes };
}

export async function closeImpersonationSession(
  sessionRef: FirebaseFirestore.DocumentReference,
  sid: string,
  endedBy: 'CUSTOMER' | 'ADMIN' | 'EXPIRED' = 'CUSTOMER',
  endedByAdmin?: string
) {
  const updateData: Record<string, any> = {
    status: endedBy === 'EXPIRED' ? 'EXPIRED' : 'ENDED',
    ended_at: new Date(),
    ended_by: endedBy,
  };
  if (endedByAdmin) updateData.ended_by_admin = endedByAdmin;
  await sessionRef.update(updateData);

  const impUid = `imp_${sid}`;
  try {
    const auth = getAuth(adminApp);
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
  } catch {
    // Auth 미연결 환경 무시
  }
}

export async function getActiveSupportAccess(db: FirebaseFirestore.Firestore, company_code: string) {
  const now = Date.now();
  const [grantSnap, sessionSnap] = await Promise.all([
    db.collection(IMPERSONATION_GRANTS_COLLECTION)
      .where('company_code', '==', company_code)
      .where('status', '==', 'OPEN')
      .get(),
    db.collection(IMPERSONATION_SESSIONS_COLLECTION)
      .where('company_code', '==', company_code)
      .where('status', '==', 'ACTIVE')
      .get(),
  ]);

  let activeGrant: any = null;
  grantSnap.forEach((d) => {
    const data = d.data() as ImpersonationGrantDoc;
    const exp = data.expires_at?.toDate ? data.expires_at.toDate().getTime() : new Date(data.expires_at).getTime();
    if (exp > now && (!activeGrant || exp > activeGrant.expires_at_ms)) {
      activeGrant = {
        grant_id: d.id,
        company_code: data.company_code,
        granted_by: data.granted_by,
        max_minutes: data.max_minutes,
        status: data.status,
        expires_at: data.expires_at?.toDate ? data.expires_at.toDate().toISOString() : data.expires_at,
        expires_at_ms: exp,
      };
    }
  });

  let activeSession: any = null;
  for (const d of sessionSnap.docs) {
    const data = d.data() as ImpersonationSessionDoc;
    const exp = data.expires_at?.toDate ? data.expires_at.toDate().getTime() : new Date(data.expires_at).getTime();
    if (exp > now) {
      activeSession = {
        sid: d.id,
        company_code: data.company_code,
        admin_uid: data.admin_uid,
        started_at: data.started_at?.toDate ? data.started_at.toDate().toISOString() : data.started_at,
        expires_at: data.expires_at?.toDate ? data.expires_at.toDate().toISOString() : data.expires_at,
        status: data.status,
      };
    } else if (data.status === 'ACTIVE') {
      await closeImpersonationSession(d.ref, d.id, 'EXPIRED');
    }
  }

  return { active_grant: activeGrant, active_session: activeSession };
}

export async function revokeSupportGrant(db: FirebaseFirestore.Firestore, company_code: string, revokedByUid: string) {
  const openGrants = await db
    .collection(IMPERSONATION_GRANTS_COLLECTION)
    .where('company_code', '==', company_code)
    .where('status', '==', 'OPEN')
    .get();

  let count = 0;
  const batch = db.batch();
  openGrants.forEach((d) => {
    count++;
    batch.update(d.ref, { status: 'REVOKED', revoked_at: new Date(), revoked_by: revokedByUid });
  });
  await batch.commit();
  return { revoked_count: count };
}

export async function terminateActiveSupportSession(
  db: FirebaseFirestore.Firestore,
  company_code: string,
  endedBy: 'CUSTOMER' | 'ADMIN' = 'CUSTOMER'
) {
  const activeSessions = await db
    .collection(IMPERSONATION_SESSIONS_COLLECTION)
    .where('company_code', '==', company_code)
    .where('status', '==', 'ACTIVE')
    .get();

  let count = 0;
  for (const d of activeSessions.docs) {
    count++;
    await closeImpersonationSession(d.ref, d.id, endedBy);
  }
  return { terminated_count: count };
}
