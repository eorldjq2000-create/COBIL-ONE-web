import { RankWeight } from '@/constants/rankWeight';
import { checkIsDirectorOrAbove } from './mboPermissions';

export async function getMboPeriods(companyRef: any) {
  const periodsSnap = await companyRef.collection('MboEvaluationPeriods').get();
  return periodsSnap.docs
    .map((doc: any) => ({
      id: doc.id,
      ...doc.data(),
    }))
    .filter((period: any) => period.status !== 'CREATING');
}

export async function getMboEvaluations(companyRef: any, authUid: string, userData: any) {
  const isDirectorOrAbove = checkIsDirectorOrAbove(userData);
  const evalsSnap = await companyRef.collection('MboEvaluations').get();
  const allEvals = evalsSnap.docs.map((doc: any) => ({
    id: doc.id,
    ...doc.data(),
  })) as any[];

  if (isDirectorOrAbove) {
    return allEvals;
  }

  // Filter relevant evaluations:
  // 1) Employee is self
  // 2) Manager (head_uid matches authUid)
  // 3) Executive qualification:
  //    - executive_uid === authUid
  //    - OR (executive_uid is null AND user is branch manager of eval branch or director/above)
  const userWeight = RankWeight[userData.rank as keyof typeof RankWeight] ?? 0;
  const isBranchMgr = userWeight === RankWeight['지점장'];

  return allEvals.filter((ev) => {
    const isSelf = ev.employee_uid === authUid;
    const isHead = ev.head_uid === authUid;

    let isExecCandidate = false;
    if (ev.executive_uid) {
      isExecCandidate = ev.executive_uid === authUid;
    } else {
      isExecCandidate = (isBranchMgr && userData.branch === ev.branch) || userWeight >= RankWeight['이사'];
    }

    return isSelf || isHead || isExecCandidate;
  });
}
