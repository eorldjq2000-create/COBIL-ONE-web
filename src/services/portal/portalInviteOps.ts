import crypto from 'crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { buildInviteLink } from '@/lib/portal/inviteToken';
import { PortalError } from '@/lib/portal/portalEmail';
import { validatePortalPathId } from '@/lib/portal/portalQuery';
import {
  buildInviteIssue,
  writeInviteIssueInTx,
  CreatePortalInviteCaller,
  CreatePortalInviteResult,
} from './portalInvite';

export async function resendInvite(
  db: Firestore,
  auth: CreatePortalInviteCaller,
  inviteId: string,
  idempotencyKey: string,
  nowMs: number = Date.now(),
  lang: string = 'ko'
): Promise<CreatePortalInviteResult> {
  if (!validatePortalPathId(inviteId)) throw new PortalError('초대를 찾을 수 없습니다.', 'NOT_FOUND', 404);
  buildInviteLink('0123456789012345678901234567890123456789012', lang);

  const reqHash = crypto.createHash('sha256').update(JSON.stringify({ op: 'resend', inviteId })).digest('hex');

  return await db.runTransaction(async (tx) => {
    const idempRef = db.collection('Companies').doc(auth.company_code).collection('System_Idempotency_Logs').doc(idempotencyKey);
    const idempSnap = await tx.get(idempRef);
    if (idempSnap.exists) {
      const d = idempSnap.data() as { request_hash?: string; saved_response?: CreatePortalInviteResult } | undefined;
      if (d?.request_hash && d.request_hash !== reqHash) {
        throw new PortalError('동일한 멱등키에 다른 요청 본문이 전송되었습니다.', 'IDEMPOTENCY_KEY_REUSED', 409);
      }
      return d!.saved_response!;
    }

    const inviteRef = db.collection('PortalInvites').doc(inviteId);
    const inviteSnap = await tx.get(inviteRef);
    if (!inviteSnap.exists) throw new PortalError('초대를 찾을 수 없습니다.', 'NOT_FOUND', 404);

    const invData = inviteSnap.data()!;
    if (invData.company_code !== auth.company_code) throw new PortalError('초대를 찾을 수 없습니다.', 'NOT_FOUND', 404);
    if (invData.status === 'USED' || invData.status === 'REVOKED') {
      throw new PortalError('대기 중인 초대만 재발송할 수 있습니다.', 'INVITE_NOT_PENDING', 409);
    }

    const compSnap = await tx.get(db.collection('Companies').doc(auth.company_code));
    const compData = (compSnap.data() || {}) as { document_profile?: { company_name?: string }; company_name?: string };
    const companyName = compData.document_profile?.company_name || compData.company_name || auth.company_code;

    const issue = buildInviteIssue({
      company_code: auth.company_code, companyName, client_id: invData.client_id,
      client_name: invData.client_name, email: invData.email, name: invData.name,
      caller_uid: auth.uid, purpose: invData.purpose, portal_uid: invData.portal_uid,
      nowMs, lang,
    });

    return writeInviteIssueInTx(tx, db, issue, idempRef, reqHash, auth.uid, nowMs, [{ ref: inviteRef, reason: 'RESENT' }]);
  });
}

export async function createResetLink(
  db: Firestore,
  auth: CreatePortalInviteCaller,
  targetUid: string,
  idempotencyKey: string,
  nowMs: number = Date.now(),
  lang: string = 'ko'
): Promise<CreatePortalInviteResult> {
  if (!validatePortalPathId(targetUid)) throw new PortalError('포털 사용자를 찾을 수 없습니다.', 'NOT_FOUND', 404);
  buildInviteLink('0123456789012345678901234567890123456789012', lang);

  const reqHash = crypto.createHash('sha256').update(JSON.stringify({ op: 'reset-link', targetUid })).digest('hex');

  return await db.runTransaction(async (tx) => {
    const idempRef = db.collection('Companies').doc(auth.company_code).collection('System_Idempotency_Logs').doc(idempotencyKey);
    const idempSnap = await tx.get(idempRef);
    if (idempSnap.exists) {
      const d = idempSnap.data() as { request_hash?: string; saved_response?: CreatePortalInviteResult } | undefined;
      if (d?.request_hash && d.request_hash !== reqHash) {
        throw new PortalError('동일한 멱등키에 다른 요청 본문이 전송되었습니다.', 'IDEMPOTENCY_KEY_REUSED', 409);
      }
      return d!.saved_response!;
    }

    const userRef = db.collection('PortalUsers').doc(targetUid);
    const userSnap = await tx.get(userRef);
    if (!userSnap.exists) throw new PortalError('포털 사용자를 찾을 수 없습니다.', 'NOT_FOUND', 404);

    const userData = userSnap.data()!;
    if (userData.company_code !== auth.company_code) throw new PortalError('포털 사용자를 찾을 수 없습니다.', 'NOT_FOUND', 404);

    if (userData.status === 'DISABLED') {
      throw new PortalError('사용 중지된 계정입니다. 새 초대를 생성해 주세요.', 'USE_REINVITE', 409);
    }
    const isAllowed = userData.status === 'ACTIVE' || (userData.status === 'PENDING_EMAIL' && userData.pending_reason === 'RESET');
    if (!isAllowed) {
      throw new PortalError('비밀번호를 재설정할 수 없는 상태입니다.', 'USE_REINVITE', 409);
    }

    const clientRef = db.collection('Companies').doc(auth.company_code).collection('Clients').doc(userData.client_id);
    const clientSnap = await tx.get(clientRef);
    const clientData = clientSnap.data() || {};
    const clientName = clientData.client_name || clientData.name || '';

    const compSnap = await tx.get(db.collection('Companies').doc(auth.company_code));
    const compData = (compSnap.data() || {}) as { document_profile?: { company_name?: string }; company_name?: string };
    const companyName = compData.document_profile?.company_name || compData.company_name || auth.company_code;

    const sameEmailSnap = await tx.get(
      db.collection('PortalInvites').where('company_code', '==', auth.company_code).where('email', '==', userData.email).where('status', '==', 'PENDING')
    );

    const issue = buildInviteIssue({
      company_code: auth.company_code, companyName, client_id: userData.client_id,
      client_name: clientName, email: userData.email, name: userData.name,
      caller_uid: auth.uid, purpose: 'RESET', portal_uid: targetUid, nowMs, lang,
    });

    const revokedDocs = sameEmailSnap.docs.map((d: any) => ({ ref: d.ref, reason: 'REPLACED' }));
    return writeInviteIssueInTx(tx, db, issue, idempRef, reqHash, auth.uid, nowMs, revokedDocs);
  });
}

export async function revokeInvite(
  db: Firestore,
  auth: CreatePortalInviteCaller,
  inviteId: string,
  idempotencyKey: string,
  nowMs: number = Date.now()
): Promise<{ invite_id: string; status: string }> {
  if (!validatePortalPathId(inviteId)) throw new PortalError('초대를 찾을 수 없습니다.', 'NOT_FOUND', 404);

  const reqHash = crypto.createHash('sha256').update(JSON.stringify({ op: 'revoke', inviteId })).digest('hex');

  return await db.runTransaction(async (tx) => {
    const idempRef = db.collection('Companies').doc(auth.company_code).collection('System_Idempotency_Logs').doc(idempotencyKey);
    const idempSnap = await tx.get(idempRef);
    if (idempSnap.exists) {
      const d = idempSnap.data() as { request_hash?: string; saved_response?: { invite_id: string; status: string } } | undefined;
      if (d?.request_hash && d.request_hash !== reqHash) {
        throw new PortalError('동일한 멱등키에 다른 요청 본문이 전송되었습니다.', 'IDEMPOTENCY_KEY_REUSED', 409);
      }
      return d!.saved_response!;
    }

    const inviteRef = db.collection('PortalInvites').doc(inviteId);
    const inviteSnap = await tx.get(inviteRef);
    if (!inviteSnap.exists) throw new PortalError('초대를 찾을 수 없습니다.', 'NOT_FOUND', 404);

    const invData = inviteSnap.data()!;
    if (invData.company_code !== auth.company_code) throw new PortalError('초대를 찾을 수 없습니다.', 'NOT_FOUND', 404);
    if (invData.status === 'USED') throw new PortalError('이미 사용된 초대입니다.', 'INVITE_ALREADY_USED', 409);

    if (invData.status !== 'REVOKED') {
      tx.update(inviteRef, { status: 'REVOKED', revoked_reason: 'MANUAL', revoked_at: nowMs, revoked_by: auth.uid });
    }

    const savedResponse = { invite_id: inviteId, status: 'REVOKED' };
    tx.set(idempRef, { request_hash: reqHash, saved_response: savedResponse, created_at: nowMs, uid: auth.uid });
    return savedResponse;
  });
}
