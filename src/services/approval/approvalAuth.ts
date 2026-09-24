import { getAdminDb } from '@/lib/firebase-admin';
import { RankType } from '@/constants/rankWeight';

export interface ApproverAuthResult {
  isMyTurn: boolean;
  skipReason: string;
  approverName: string;
}

export async function resolveApproverAuth(
  t: FirebaseFirestore.Transaction,
  company_code: string,
  approverUid: string,
  stepUid: string | undefined,
  pendingSince?: string,
  docBranch?: string,
  requesterUid?: string
): Promise<ApproverAuthResult> {
  const db = getAdminDb();

  // 기안자 본인은 어떤 경우에도 승인 불가 (403)
  if (requesterUid && approverUid === requesterUid) {
    const err: any = new Error('기안자 본인은 결재를 승인할 수 없습니다.');
    err.status = 403;
    throw err;
  }

  const isMyTurn = !!stepUid && stepUid === approverUid;

  const approverDocSnap = await t.get(db.collection('Users').doc(approverUid));
  const approverData = approverDocSnap.data() || {};

  // 테넌트 격리 (Tenant Isolation) 방어
  if (approverData.company_code && approverData.company_code !== company_code) {
    const err: any = new Error('타 회사의 사용자 문서입니다.');
    err.status = 403;
    throw err;
  }

  if (approverData.is_approved !== true) {
    const err: any = new Error('미승인 계정은 결재를 수행할 수 없습니다.');
    err.status = 403;
    throw err;
  }

  const approverRank: RankType = (approverData.rank as RankType) || '사원';
  const approverRole = approverData.role || 'STAFF';

  let skipReason = '';
  if (!isMyTurn) {
    const isMaster = approverRole === 'master' || approverRank === '대표';
    if (!isMaster) {
      const err: any = new Error('순번 외 직권 승인은 대표(master)만 가능합니다.');
      err.status = 403;
      throw err;
    }
    skipReason = '대표 직권승인';
  }

  return {
    isMyTurn,
    skipReason,
    approverName: approverData.user_name || '결재자'
  };
}
