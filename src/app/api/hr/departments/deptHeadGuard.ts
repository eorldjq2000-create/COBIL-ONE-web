import { Firestore } from 'firebase-admin/firestore';
import { RankType, RankWeight } from '@/constants/rankWeight';

export interface CheckDeptAssigneeParams {
  adminDb: Firestore;
  company_code: string;
  caller: {
    uid: string;
    role?: string;
    rank?: string;
  };
  assigneeUid: string | null | undefined;
  fieldLabel: '부서장' | '담당 임원';
}

export type DeptHeadGuardResult =
  | { ok: true }
  | { ok: false; status: 400 | 403; error: string };

export async function checkDeptAssignee({
  adminDb,
  company_code,
  caller,
  assigneeUid,
  fieldLabel,
}: CheckDeptAssigneeParams): Promise<DeptHeadGuardResult> {
  if (!assigneeUid) {
    return { ok: true };
  }

  const isMaster = caller.role === 'master';
  const isAdmin = caller.role === 'admin';
  if (isMaster || isAdmin) {
    return { ok: true };
  }

  if (assigneeUid === caller.uid) {
    return {
      ok: false,
      status: 403,
      error: `본인은 ${fieldLabel}으로 지정할 수 없습니다.`,
    };
  }

  const userDoc = await adminDb.collection('Users').doc(assigneeUid).get();
  if (!userDoc.exists) {
    return {
      ok: false,
      status: 400,
      error: `${fieldLabel}으로 지정한 직원을 찾을 수 없습니다.`,
    };
  }

  const uData = userDoc.data() || {};
  if (uData.company_code && uData.company_code !== company_code) {
    return {
      ok: false,
      status: 403,
      error: `다른 회사 직원은 ${fieldLabel}으로 지정할 수 없습니다.`,
    };
  }

  const callerRank = (typeof caller.rank === 'string' && Object.prototype.hasOwnProperty.call(RankWeight, caller.rank))
    ? (caller.rank as RankType)
    : '사원';
  const callerWeight = RankWeight[callerRank];

  const targetRank = (typeof uData.rank === 'string' && Object.prototype.hasOwnProperty.call(RankWeight, uData.rank))
    ? (uData.rank as RankType)
    : '사원';
  const targetWeight = RankWeight[targetRank];

  if (targetWeight >= callerWeight) {
    return {
      ok: false,
      status: 403,
      error: `동급 또는 상급 직원은 ${fieldLabel}으로 지정할 수 없습니다.`,
    };
  }

  return { ok: true };
}
