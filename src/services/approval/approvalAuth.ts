import { getAdminDb } from '@/lib/firebase-admin';
import { RankWeight, RankType } from '@/constants/rankWeight';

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
  docBranch?: string
): Promise<ApproverAuthResult> {
  const db = getAdminDb();
  const isMyTurn = !!stepUid && stepUid === approverUid;

  const approverDocSnap = await t.get(db.collection('Users').doc(approverUid));
  const approverData = approverDocSnap.data() || {};

  // 테넌트 격리 (Tenant Isolation) 방어
  if (approverData.company_code && approverData.company_code !== company_code) {
    throw new Error('타 회사의 사용자 문서입니다.');
  }

  if (approverData.is_approved !== true) {
    throw new Error('미승인 계정은 결재를 수행할 수 없습니다.');
  }

  const approverRank: RankType = (approverData.rank as RankType) || '사원';
  const approverBranch = approverData.branch || '';
  const approverRole = approverData.role || 'STAFF';

  const approverWeight = RankWeight[approverRank] || 10;
  const isBranchManager = (approverRank === '지점장' || approverWeight >= 50) && (docBranch ? approverBranch === docBranch : true);
  const isHQAdmin = approverWeight >= 50 || approverRole === 'master';

  let skipReason = '';
  if (!isMyTurn) {
    const hoursPending = pendingSince ? (Date.now() - new Date(pendingSince).getTime()) / 3600000 : 0;
    if (isBranchManager) {
      skipReason = '지점장 대리결재';
    } else if (isHQAdmin) {
      skipReason = 'HQ 관리자 직권승인';
    } else if (hoursPending >= 24) {
      skipReason = '24시간 경과 자동직권승인';
    } else {
      throw new Error('결재 권한이 없습니다 (24시간 타임아웃 미달).');
    }
  }

  return {
    isMyTurn,
    skipReason,
    approverName: approverData.user_name || '결재자'
  };
}
