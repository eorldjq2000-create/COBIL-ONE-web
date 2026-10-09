import type { Firestore } from 'firebase-admin/firestore';
import type { Auth } from 'firebase-admin/auth';

export interface PortalPurgeResult {
  portal_users: number;
  invites: number;
  email_claims: number;
}

/**
 * 회사 삭제 시 포털 계정(Auth/Firestore)·초대·이메일 예약 일괄 파기 (설계 §7)
 */
export async function purgePortalForCompany(
  db: Pick<Firestore, 'collection' | 'recursiveDelete'>,
  auth: Pick<Auth, 'deleteUsers'>,
  companyId: string
): Promise<PortalPurgeResult> {
  if (!companyId) {
    throw new Error('companyId is required');
  }

  // 1. PortalUsers 조회
  const usersCol = db.collection('PortalUsers');
  const usersSnap = usersCol && typeof usersCol.where === 'function'
    ? await usersCol.where('company_code', '==', companyId).get()
    : { docs: [] };

  const uids = usersSnap.docs.map((doc) => doc.id);

  // 2. Auth deleteUsers 1000개씩 청크 처리
  if (uids.length > 0 && auth && typeof auth.deleteUsers === 'function') {
    for (let i = 0; i < uids.length; i += 1000) {
      const chunk = uids.slice(i, i + 1000);
      const deleteResult = await auth.deleteUsers(chunk);
      if (deleteResult.failureCount > 0) {
        const nonIgnorableErrors = (deleteResult.errors || []).filter(
          (err) => err.error.code !== 'auth/user-not-found'
        );
        if (nonIgnorableErrors.length > 0) {
          const firstErr = nonIgnorableErrors[0].error;
          throw new Error(
            firstErr.message || firstErr.code || 'Failed to delete portal users from auth'
          );
        }
      }
    }
  }

  // 3. PortalUsers 문서 및 Private 하위 재귀 삭제
  for (const doc of usersSnap.docs) {
    await db.recursiveDelete(doc.ref);
  }

  // 4. PortalInvites 삭제
  const invitesCol = db.collection('PortalInvites');
  const invitesSnap = invitesCol && typeof invitesCol.where === 'function'
    ? await invitesCol.where('company_code', '==', companyId).get()
    : { docs: [] };

  for (const doc of invitesSnap.docs) {
    await doc.ref.delete();
  }

  // 5. PortalEmailClaims 삭제
  const emailClaimsCol = db.collection('PortalEmailClaims');
  const emailClaimsSnap = emailClaimsCol && typeof emailClaimsCol.where === 'function'
    ? await emailClaimsCol.where('company_code', '==', companyId).get()
    : { docs: [] };

  for (const doc of emailClaimsSnap.docs) {
    await doc.ref.delete();
  }

  return {
    portal_users: usersSnap.docs.length,
    invites: invitesSnap.docs.length,
    email_claims: emailClaimsSnap.docs.length,
  };
}
