export async function createEvaluationPeriod(
  companyRef: any,
  db: any,
  company_code: string,
  authUid: string,
  payload: any
) {
  const { name, start_date, end_date } = payload || {};
  if (!name || !start_date || !end_date) {
    return { error: 'name, start_date, end_date가 필요합니다.', status: 400 };
  }

  const periodRef = companyRef.collection('MboEvaluationPeriods').doc();
  const periodData = {
    name,
    status: 'OPEN',
    start_date,
    end_date,
    created_by: authUid,
    created_at: new Date().toISOString(),
  };
  await periodRef.set(periodData);

  // 전 직원 및 부서 데이터 조회하여 (직원, 소속부서) 조합마다 평가 문서 일괄 생성
  const usersSnap = await db.collection('Users').where('company_code', '==', company_code).get();
  const deptsSnap = await companyRef.collection('Departments').get();

  const deptsMap = new Map<string, any>();
  deptsSnap.docs.forEach((doc: any) => {
    deptsMap.set(doc.id, { id: doc.id, ...doc.data() });
  });

  const batch = db.batch();
  let evalCount = 0;

  for (const uDoc of usersSnap.docs) {
    const uData = uDoc.data();
    const empUid = uDoc.id;
    const empName = uData.user_name || uData.email || '미지정';

    const deptIds: string[] = Array.isArray(uData.dept_ids)
      ? uData.dept_ids
      : uData.dept_id
      ? [uData.dept_id]
      : [];

    if (deptIds.length === 0) continue;

    for (const deptId of deptIds) {
      const deptObj = deptsMap.get(deptId);
      if (!deptObj) continue;

      const evalRef = companyRef.collection('MboEvaluations').doc();
      const evalData = {
        period_id: periodRef.id,
        period_name: name,
        employee_uid: empUid,
        employee_name: empName,
        dept_id: deptObj.id,
        dept_name: deptObj.dept_name || '미지정 부서',
        branch: deptObj.branch || '본사',
        head_uid: deptObj.head_uid || null,
        executive_uid: deptObj.executive_uid || null,
        status: 'SELF_PENDING',
        self_score: null,
        self_comment: null,
        self_submitted_at: null,
        manager_score: null,
        manager_comment: null,
        manager_submitted_at: null,
        manager_actual_uid: null,
        executive_score: null,
        executive_comment: null,
        executive_submitted_at: null,
        executive_actual_uid: null,
        weighted_total_score: null,
        grade: null,
        created_at: new Date().toISOString(),
      };

      batch.set(evalRef, evalData);
      evalCount++;
    }
  }

  await batch.commit();
  return { success: true, period_id: periodRef.id, created_evaluations_count: evalCount };
}

export async function closeEvaluationPeriod(companyRef: any, authUid: string, payload: any) {
  const { period_id } = payload || {};
  if (!period_id) {
    return { error: 'period_id가 필요합니다.', status: 400 };
  }
  await companyRef.collection('MboEvaluationPeriods').doc(period_id).update({
    status: 'CLOSED',
    closed_at: new Date().toISOString(),
    closed_by: authUid,
  });
  return { success: true };
}
