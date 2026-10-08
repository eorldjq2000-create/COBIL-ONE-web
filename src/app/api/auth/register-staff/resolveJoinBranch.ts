import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { branchesCol, findBranchByName, HQ_NAME } from '@/lib/branch/branchMaster';
import { isHqBranch } from '@/lib/branch/isHqBranch';

// register-staff 트랜잭션이 던지는 오류 코드 → 응답(라우트 200줄 확보용으로 이곳에 둔다)
export const REGISTER_ERROR_MAP: Record<string, { error: string; code: string; status: number }> = {
  ALREADY_REGISTERED: { error: '이미 가입된 유저이거나 소속된 회사가 있습니다.', code: 'ALREADY_REGISTERED', status: 409 },
  INVALID_COMPANY: { error: '유효하지 않은 회사 코드입니다.', code: 'INVALID_COMPANY', status: 404 },
  PERSONAL_PLAN: { error: '개인용 체험판 계정에는 직원을 가입시킬 수 없습니다.', code: 'PERSONAL_PLAN', status: 400 },
  BLOCKED_COMPANY: { error: '현재 사용이 정지된 회사입니다.', code: 'BLOCKED_COMPANY', status: 403 },
  LIMIT_EXCEEDED: { error: '회사의 직원 수 한도를 초과했습니다.', code: 'LIMIT_EXCEEDED', status: 403 },
  INVALID_BRANCH_CODE: { error: '유효하지 않은 지점 코드입니다.', code: 'INVALID_BRANCH_CODE', status: 400 },
  BRANCH_CHANGED: { error: '초대받은 지점이 삭제되었거나 이름이 바뀌었습니다. 관리자에게 새 초대를 요청하세요.', code: 'BRANCH_CHANGED', status: 409 },
};

export interface JoinBranch {
  branch: string | null;
  branch_uid: string | null;
}

/**
 * 가입 시 소속 지점을 지점 마스터로 해석한다(트랜잭션 읽기 — 쓰기보다 먼저 호출할 것).
 * - 지점 코드: 코드 문서의 branch_uid(ACTIVE) → 이름으로 찾기 → 못 찾으면 이름만(이관이 ID 를 채움)
 * - 초대: 이름으로 찾기 → 못 찾으면 스위치 켜진 회사는 409, 꺼진 회사는 이름만
 */
export async function resolveJoinBranch(
  t: Transaction,
  db: Firestore,
  cc: string,
  p: { codeDoc?: Record<string, any> | null; inviteBranchName?: string | null; switchOn: boolean }
): Promise<JoinBranch> {
  if (p.codeDoc) {
    const uid = typeof p.codeDoc.branch_uid === 'string' ? p.codeDoc.branch_uid : '';
    if (uid) {
      const snap = await t.get(branchesCol(db, cc).doc(uid));
      const d = snap.exists ? snap.data() : null;
      if (d && d.status !== 'DELETED' && !d.is_hq) return { branch: String(d.name), branch_uid: uid };
    }
    const name = typeof p.codeDoc.branch_name === 'string' ? p.codeDoc.branch_name : null;
    if (!name) {
      if (p.switchOn) throw new Error('BRANCH_CHANGED');
      return { branch: null, branch_uid: null };
    }
    const hit = await findBranchByName(t, db, cc, name);
    if (hit) return { branch: hit.name, branch_uid: hit.uid };
    if (p.switchOn) throw new Error('BRANCH_CHANGED');
    return { branch: name, branch_uid: null };
  }

  const inviteName = typeof p.inviteBranchName === 'string' && p.inviteBranchName.trim() ? p.inviteBranchName.trim() : null;
  if (!inviteName) return { branch: null, branch_uid: null };
  if (isHqBranch(inviteName)) return { branch: HQ_NAME, branch_uid: null };
  const hit = await findBranchByName(t, db, cc, inviteName);
  if (hit) return { branch: hit.name, branch_uid: hit.uid };
  if (p.switchOn) throw new Error('BRANCH_CHANGED');
  return { branch: inviteName, branch_uid: null };
}
