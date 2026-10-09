import type { Firestore } from 'firebase-admin/firestore';
import type { Auth } from 'firebase-admin/auth';
import { PortalError } from '@/lib/portal/portalEmail';
import { validatePortalPathId } from '@/lib/portal/portalQuery';
import type { CreatePortalInviteCaller } from './portalInvite';

export interface DisablePortalUserInput {
  reason: string;
}

export interface DisablePortalUserResult {
  success: boolean;
  uid: string;
  status: string;
  alreadyDisabled?: boolean;
}

export async function disablePortalUser(
  db: Firestore,
  adminAuth: Auth,
  auth: CreatePortalInviteCaller,
  uid: string,
  input: DisablePortalUserInput,
  nowMs: number = Date.now()
): Promise<DisablePortalUserResult> {
  if (!validatePortalPathId(uid)) {
    throw new PortalError('포털 사용자를 찾을 수 없습니다.', 'NOT_FOUND', 404);
  }

  const reason = input?.reason?.trim();
  if (!reason || reason.length < 1 || reason.length > 200) {
    throw new PortalError('사유는 1자 이상 200자 이하로 입력해야 합니다.', 'INVALID_INPUT', 400);
  }

  const txResult = await db.runTransaction(async (tx) => {
    const userRef = db.collection('PortalUsers').doc(uid);
    const userSnap = await tx.get(userRef);
    if (!userSnap.exists) {
      throw new PortalError('포털 사용자를 찾을 수 없습니다.', 'NOT_FOUND', 404);
    }

    const userData = userSnap.data()!;
    if (userData.company_code !== auth.company_code) {
      throw new PortalError('포털 사용자를 찾을 수 없습니다.', 'NOT_FOUND', 404);
    }

    if (userData.status === 'DISABLED') {
      return { alreadyDisabled: true, uid };
    }

    const devicesRef = userRef.collection('Private').doc('devices');
    await tx.get(devicesRef);

    tx.delete(devicesRef);
    tx.update(userRef, {
      status: 'DISABLED',
      session_version: (userData.session_version ?? 0) + 1,
      disabled_reason: reason,
      disabled_by: auth.uid,
      disabled_at: nowMs,
    });

    return { alreadyDisabled: false, uid };
  });

  if (txResult.alreadyDisabled) {
    return { success: true, uid, status: 'DISABLED', alreadyDisabled: true };
  }

  // 트랜잭션 완료 후 Firebase Auth 비활성화 및 토큰 회수
  // Auth 호출 실패는 throw하여 상태는 DISABLED로 보존하고 상위에서 500 처리
  await adminAuth.updateUser(uid, { disabled: true });
  await adminAuth.revokeRefreshTokens(uid);

  return { success: true, uid, status: 'DISABLED' };
}
