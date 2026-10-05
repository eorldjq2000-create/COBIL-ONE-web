import { calculateMboGrades } from '@/lib/hr/mboEngine';
import { checkIsBranchManager, checkIsDirectorOrAbove } from './mboPermissions';

export async function submitSelfEvaluation(companyRef: any, authUid: string, payload: any) {
  const { eval_id, self_score, self_comment } = payload || {};
  if (!eval_id || self_score === undefined || self_score === null) {
    return { error: 'eval_id와 self_score가 필요합니다.', status: 400 };
  }
  const numericScore = Number(self_score);
  if (isNaN(numericScore) || numericScore < 0 || numericScore > 100) {
    return { error: '점수는 0~100 사이이어야 합니다.', status: 400 };
  }

  const evalRef = companyRef.collection('MboEvaluations').doc(eval_id);
  const db = companyRef.firestore;

  return await db.runTransaction(async (tx: any) => {
    const evalDoc = await tx.get(evalRef);
    if (!evalDoc.exists) {
      return { error: '평가 항목을 찾을 수 없습니다.', status: 404 };
    }
    const evalData = evalDoc.data()!;

    if (evalData.employee_uid !== authUid) {
      return { error: '본인의 평가 항목만 자가평가를 제출할 수 있습니다.', status: 403 };
    }
    if (evalData.status !== 'SELF_PENDING') {
      return { error: '이미 처리된 평가입니다.', status: 409 };
    }

    tx.update(evalRef, {
      self_score: numericScore,
      self_comment: self_comment || '',
      self_submitted_at: new Date().toISOString(),
      status: 'MANAGER_PENDING',
    });
    return { success: true };
  });
}

export async function submitManagerEvaluation(companyRef: any, authUid: string, payload: any) {
  const { eval_id, manager_score, manager_comment } = payload || {};
  if (!eval_id || manager_score === undefined || manager_score === null) {
    return { error: 'eval_id와 manager_score가 필요합니다.', status: 400 };
  }
  const numericScore = Number(manager_score);
  if (isNaN(numericScore) || numericScore < 0 || numericScore > 100) {
    return { error: '점수는 0~100 사이이어야 합니다.', status: 400 };
  }

  const evalRef = companyRef.collection('MboEvaluations').doc(eval_id);
  const db = companyRef.firestore;

  return await db.runTransaction(async (tx: any) => {
    const evalDoc = await tx.get(evalRef);
    if (!evalDoc.exists) {
      return { error: '평가 항목을 찾을 수 없습니다.', status: 404 };
    }
    const evalData = evalDoc.data()!;

    if (evalData.status !== 'MANAGER_PENDING') {
      return { error: '이미 처리된 평가입니다.', status: 409 };
    }

    if (evalData.head_uid !== authUid) {
      return { error: '지정된 부서장만 부서장 평가를 제출할 수 있습니다.', status: 403 };
    }

    tx.update(evalRef, {
      manager_score: numericScore,
      manager_comment: manager_comment || '',
      manager_submitted_at: new Date().toISOString(),
      manager_actual_uid: authUid,
      status: 'EXECUTIVE_PENDING',
    });
    return { success: true };
  });
}

export async function submitExecutiveEvaluation(companyRef: any, authUid: string, userData: any, payload: any) {
  const { eval_id, executive_score, executive_comment } = payload || {};
  if (!eval_id || executive_score === undefined || executive_score === null) {
    return { error: 'eval_id와 executive_score가 필요합니다.', status: 400 };
  }
  const numericScore = Number(executive_score);
  if (isNaN(numericScore) || numericScore < 0 || numericScore > 100) {
    return { error: '점수는 0~100 사이이어야 합니다.', status: 400 };
  }

  const evalRef = companyRef.collection('MboEvaluations').doc(eval_id);
  const db = companyRef.firestore;

  return await db.runTransaction(async (tx: any) => {
    const evalDoc = await tx.get(evalRef);
    if (!evalDoc.exists) {
      return { error: '평가 항목을 찾을 수 없습니다.', status: 404 };
    }
    const evalData = evalDoc.data()!;

    if (evalData.status !== 'EXECUTIVE_PENDING') {
      return { error: '이미 처리된 평가입니다.', status: 409 };
    }

    let canSubmitExec = false;
    if (evalData.executive_uid) {
      canSubmitExec = evalData.executive_uid === authUid;
    } else {
      canSubmitExec = checkIsBranchManager(userData, evalData.branch) || checkIsDirectorOrAbove(userData);
    }

    if (!canSubmitExec) {
      return { error: '해당 부서의 임원 평가 권한이 없습니다.', status: 403 };
    }

    const selfScore = evalData.self_score ?? 0;
    const managerScore = evalData.manager_score ?? 0;
    const calcResults = calculateMboGrades([
      {
        emp_id: evalData.employee_uid,
        emp_name: evalData.employee_name,
        self_score: selfScore,
        manager_score: managerScore,
        executive_score: numericScore,
      },
    ]);

    const finalResult = calcResults[0];

    tx.update(evalRef, {
      executive_score: numericScore,
      executive_comment: executive_comment || '',
      executive_submitted_at: new Date().toISOString(),
      executive_actual_uid: authUid,
      weighted_total_score: finalResult.weighted_total_score,
      grade: finalResult.grade,
      status: 'COMPLETED',
    });

    return {
      success: true,
      weighted_total_score: finalResult.weighted_total_score,
      grade: finalResult.grade,
    };
  });
}
