import crypto from 'crypto';
import type { Firestore } from 'firebase-admin/firestore';
import type { Auth } from 'firebase-admin/auth';
import { generateInviteToken, hashInviteToken, generateConfirmCode, buildInviteLink } from '@/lib/portal/inviteToken';
import { normalizePortalEmail, hashPortalEmail, PortalError } from '@/lib/portal/portalEmail';
import { isPortalClaim } from '@/lib/portal/portalClaim';
import { PORTAL_INVITE_CONSTANTS } from '@/lib/portal/portalConstants';
import type { PortalEmailClaimDoc } from '@/lib/portal/emailLease';

export interface CreatePortalInviteInput {
  client_id: string;
  email: string;
  name: string;
}

export interface CreatePortalInviteCaller {
  uid: string;
  company_code: string;
}

export interface CreatePortalInviteResult {
  invite_id: string;
  link?: string;
  code?: string;
  expires_at: number;
  mail: { subject: string; body?: string };
  reissue_required?: boolean;
}

export interface BuildInviteIssueInput {
  company_code: string; companyName: string; client_id: string; client_name: string;
  email: string; name: string; caller_uid: string; purpose?: 'INVITE' | 'RESET';
  portal_uid?: string; nowMs?: number; lang?: string;
}

export interface BuiltInviteIssue {
  token: string; tokenHash: string; code: string; codeHash: string;
  link: string; expiresAt: number; mailSubject: string; mailBody: string;
  inviteDoc: Record<string, any>; savedMeta: CreatePortalInviteResult; result: CreatePortalInviteResult;
}

export function buildInviteIssue(input: BuildInviteIssueInput): BuiltInviteIssue {
  const nowMs = input.nowMs ?? Date.now();
  const lang = input.lang ?? 'ko';
  const token = generateInviteToken();
  const tokenHash = hashInviteToken(token);
  const code = generateConfirmCode();
  const codeHash = crypto.createHash('sha256').update(tokenHash + ':' + code).digest('hex');
  const link = buildInviteLink(token, lang);
  const expiresAt = nowMs + PORTAL_INVITE_CONSTANTS.expiresMs;

  const isReset = input.purpose === 'RESET';
  const mailSubject = isReset ? `[${input.companyName}] 고객 조회 포털 비밀번호 재설정` : `[${input.companyName}] 고객 조회 포털 초대`;
  const mailBody = isReset
    ? `${input.name}님, 안녕하세요.\n${input.companyName}에서 고객 조회 포털 비밀번호 재설정 링크를 안내해 드립니다.\n\n아래 링크를 눌러 비밀번호를 재설정해 주세요:\n${link}\n\n* 확인 코드는 담당자가 전화·문자로 따로 알려 드립니다.\n* 본 링크는 7일간 유효합니다.`
    : `${input.name}님, 안녕하세요.\n${input.companyName}에서 고객 조회 포털에 초대합니다.\n\n아래 링크를 눌러 가입을 완료해 주세요:\n${link}\n\n* 확인 코드는 담당자가 전화·문자로 따로 알려 드립니다.\n* 본 링크는 7일간 유효합니다.`;

  const inviteDoc: Record<string, any> = {
    company_code: input.company_code, client_id: input.client_id, client_name: input.client_name,
    email: input.email, name: input.name, purpose: input.purpose || 'INVITE', code_hash: codeHash,
    code_attempters: {}, code_fail_total: 0, reserve_count: 0, status: 'PENDING',
    expires_at: expiresAt, created_by: input.caller_uid, created_at: nowMs,
    ...(input.portal_uid ? { portal_uid: input.portal_uid } : {}),
  };

  const savedMeta: CreatePortalInviteResult = {
    invite_id: tokenHash, expires_at: expiresAt, mail: { subject: mailSubject }, reissue_required: true,
  };
  const result: CreatePortalInviteResult = {
    invite_id: tokenHash, link, code, expires_at: expiresAt, mail: { subject: mailSubject, body: mailBody },
  };

  return { token, tokenHash, code, codeHash, link, expiresAt, mailSubject, mailBody, inviteDoc, savedMeta, result };
}

export function writeInviteIssueInTx(
  tx: any, db: Firestore, issue: BuiltInviteIssue,
  idempRef?: any, reqHash?: string, caller_uid?: string, nowMs: number = Date.now(),
  revokedDocs?: Array<{ ref: any; reason: string }>
): CreatePortalInviteResult {
  if (revokedDocs) {
    for (const item of revokedDocs) {
      tx.update(item.ref, { status: 'REVOKED', revoked_reason: item.reason, revoked_at: nowMs, revoked_by: caller_uid || issue.inviteDoc.created_by });
    }
  }
  tx.set(db.collection('PortalInvites').doc(issue.tokenHash), issue.inviteDoc);
  if (idempRef && reqHash) {
    tx.set(idempRef, { request_hash: reqHash, saved_response: issue.savedMeta, created_at: nowMs, uid: caller_uid || issue.inviteDoc.created_by });
  }
  return issue.result;
}

export async function createPortalInvite(
  db: Firestore,
  auth: CreatePortalInviteCaller,
  adminAuth: Auth,
  body: CreatePortalInviteInput,
  idempotencyKey: string,
  nowMs: number = Date.now(),
  lang: string = 'ko'
): Promise<CreatePortalInviteResult> {
  buildInviteLink('0123456789012345678901234567890123456789012', lang);

  const normalizedEmail = normalizePortalEmail(body.email);
  const emailHash = hashPortalEmail(normalizedEmail);

  const clientSnap = await db.collection('Companies').doc(auth.company_code).collection('Clients').doc(body.client_id).get();
  if (!clientSnap.exists) throw new PortalError('거래처를 찾을 수 없습니다.', 'NOT_FOUND', 404);

  const clientData = clientSnap.data() as { company_code?: string; is_deleted?: boolean; status?: string; client_name?: string; name?: string } | undefined;
  if (!clientData || clientData.is_deleted === true || clientData.status === 'DELETED' || clientData.status === 'INACTIVE' || (clientData.company_code && clientData.company_code !== auth.company_code)) {
    throw new PortalError('거래처를 찾을 수 없습니다.', 'NOT_FOUND', 404);
  }
  const clientName = clientData.client_name || clientData.name || '';

  let authUser: { uid: string; customClaims?: Record<string, unknown> } | null = null;
  try {
    authUser = await adminAuth.getUserByEmail(normalizedEmail);
  } catch (err: unknown) {
    if ((err as { code?: string })?.code === 'auth/user-not-found') authUser = null;
    else throw err;
  }

  if (authUser) {
    if (!isPortalClaim(authUser.customClaims)) {
      throw new PortalError('초대할 수 없는 이메일 주소입니다.', 'EMAIL_NOT_ALLOWED', 409);
    }
    const portalUserSnap = await db.collection('PortalUsers').doc(authUser.uid).get();
    if (portalUserSnap.exists) {
      const puData = portalUserSnap.data()!;
      if (puData.company_code !== auth.company_code || puData.client_id !== body.client_id) {
        throw new PortalError('이미 다른 포털에 등록된 이메일입니다.', 'EMAIL_IN_OTHER_PORTAL', 409);
      }
      if (puData.status === 'ACTIVE') throw new PortalError('이미 활성화된 포털 계정입니다.', 'ALREADY_ACTIVE', 409);
    }
  }

  const claimSnap = await db.collection('PortalEmailClaims').doc(emailHash).get();
  if (claimSnap.exists) {
    const claimData = claimSnap.data() as PortalEmailClaimDoc;
    if (claimData.state === 'BOUND' && (claimData.company_code !== auth.company_code || claimData.client_id !== body.client_id)) {
      throw new PortalError('이미 다른 포털에 등록된 이메일입니다.', 'EMAIL_IN_OTHER_PORTAL', 409);
    }
  }

  const activeUserQuery = await db.collection('PortalUsers')
    .where('company_code', '==', auth.company_code)
    .where('client_id', '==', body.client_id)
    .where('email', '==', normalizedEmail)
    .where('status', '==', 'ACTIVE')
    .limit(1)
    .get();
  if (!activeUserQuery.empty) throw new PortalError('이미 활성화된 포털 계정입니다.', 'ALREADY_ACTIVE', 409);

  const reqHash = crypto.createHash('sha256').update(JSON.stringify({ client_id: body.client_id, email: normalizedEmail, name: body.name })).digest('hex');

  return await db.runTransaction(async (tx) => {
    const idempRef = db.collection('Companies').doc(auth.company_code).collection('System_Idempotency_Logs').doc(idempotencyKey);
    const idempSnap = await tx.get(idempRef);

    if (idempSnap.exists) {
      const idempData = idempSnap.data() as { request_hash?: string; saved_response?: CreatePortalInviteResult } | undefined;
      if (idempData?.request_hash && idempData.request_hash !== reqHash) {
        throw new PortalError('동일한 멱등키에 다른 요청 본문이 전송되었습니다.', 'IDEMPOTENCY_KEY_REUSED', 409);
      }
      return idempData!.saved_response!;
    }

    const pendingSnap = await tx.get(db.collection('PortalInvites').where('company_code', '==', auth.company_code).where('status', '==', 'PENDING'));
    const sameEmailSnap = await tx.get(db.collection('PortalInvites').where('company_code', '==', auth.company_code).where('email', '==', normalizedEmail).where('status', '==', 'PENDING'));
    const compSnap = await tx.get(db.collection('Companies').doc(auth.company_code));

    if (pendingSnap.size >= 200) {
      throw new PortalError('초대 대기 수가 한도를 초과했습니다.', 'INVITE_QUOTA', 409);
    }

    const compData = (compSnap.data() || {}) as { document_profile?: { company_name?: string }; company_name?: string };
    const companyName = compData.document_profile?.company_name || compData.company_name || auth.company_code;

    const issue = buildInviteIssue({
      company_code: auth.company_code,
      companyName,
      client_id: body.client_id,
      client_name: clientName,
      email: normalizedEmail,
      name: body.name,
      caller_uid: auth.uid,
      nowMs,
      lang,
    });

    const revokedDocs = sameEmailSnap.docs.map((d: any) => ({ ref: d.ref, reason: 'REPLACED' }));
    return writeInviteIssueInTx(tx, db, issue, idempRef, reqHash, auth.uid, nowMs, revokedDocs);
  });
}
