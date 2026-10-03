import { FieldValue, Transaction, DocumentReference } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { hashInviteCode } from '@/lib/hr/staffInvites/inviteCode';
import { RANK_PERMISSION_LEVELS } from '@/lib/noticePermission';

export class StaffInviteError extends Error {
  code: string;
  status: number;

  constructor(message: string, code: string, status = 400) {
    super(message);
    this.name = 'StaffInviteError';
    this.code = code;
    this.status = status;
  }
}

export interface AcceptStaffInviteParams {
  transaction: Transaction;
  company_code: string;
  inviteCode: string;
  uid: string;
  targetBranchName?: string | null;
  companyRef?: DocumentReference;
}

export interface AcceptedStaffData {
  inviteId: string;
  user_name: string;
  rank: string;
  department: string | null;
  join_date: string | null;
  employee_id: string | null;
  phone: string | null;
  branch: string | null;
  permission_level: number;
}

export async function acceptStaffInvite(params: AcceptStaffInviteParams): Promise<AcceptedStaffData> {
  const { transaction, company_code, inviteCode, uid, targetBranchName, companyRef } = params;
  const cleanCompanyCode = company_code.trim().toUpperCase();
  const codeHash = hashInviteCode(cleanCompanyCode, inviteCode);

  const invitesRef = getAdminDb()
    .collection('Companies')
    .doc(cleanCompanyCode)
    .collection('StaffInvites');

  const query = invitesRef.where('code_hash', '==', codeHash);
  const querySnap = await transaction.get(query);

  if (querySnap.empty) {
    throw new StaffInviteError('유효하지 않은 초대 코드입니다.', 'INVALID_INVITE', 400);
  }

  const inviteDoc = querySnap.docs[0];
  const data = inviteDoc.data();

  if (data.status !== 'PENDING') {
    throw new StaffInviteError('이미 사용되었거나 유효하지 않은 초대 코드입니다.', 'INVALID_INVITE', 400);
  }

  const now = new Date();
  if (data.expires_at && data.expires_at.toDate() <= now) {
    throw new StaffInviteError('만료된 초대 코드입니다.', 'INVALID_INVITE', 400);
  }

  transaction.update(inviteDoc.ref, {
    status: 'ACCEPTED',
    accepted_uid: uid,
    accepted_at: FieldValue.serverTimestamp(),
    name: FieldValue.delete(),
    email: FieldValue.delete(),
    phone: FieldValue.delete(),
  });

  if (companyRef) {
    transaction.update(companyRef, {
      invite_quota_rev: FieldValue.increment(1),
    });
  }

  const rank = (data.rank as string) || '사원';
  const permission_level = RANK_PERMISSION_LEVELS[rank] || 1;
  const branch = (data.branch as string) || targetBranchName || null;

  return {
    inviteId: inviteDoc.id,
    user_name: data.name,
    rank,
    department: data.department || null,
    join_date: data.join_date || null,
    employee_id: data.employee_id || null,
    phone: data.phone || null,
    branch,
    permission_level,
  };
}
