import { createHash } from 'crypto';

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

  const periodId = 'p_' + createHash('sha256').update(`${company_code}|${name}|${start_date}|${end_date}`).digest('hex').slice(0, 24);
  const periodRef = companyRef.collection('MboEvaluationPeriods').doc(periodId);

  // 평가 기간 중복 검증 (옛 임의 ID 기간 포함)
  const existingPeriodSnap = await companyRef
    .collection('MboEvaluationPeriods')
    .where('name', '==', name)
    .where('start_date', '==', start_date)
    .where('end_date', '==', end_date)
    .get();

  const duplicateDocs = existingPeriodSnap.docs.filter((doc: any) => {
    const data = doc.data() || {};
    return !(doc.id === periodId && data.status === 'CREATING');
  });
  if (duplicateDocs.length > 0) {
    return { error: '같은 평가 기간이 이미 있습니다.', status: 409 };
  }

  const existing = await periodRef.get();
  if (existing.exists && existing.data()?.status !== 'CREATING') {
    return { error: '같은 평가 기간이 이미 있습니다.', status: 409 };
  }

  // 전 직원 및 부서 데이터 조회하여 (직원, 소속부서) 조합마다 평가 문서 일괄 생성
  const usersSnap = await db.collection('Users').where('company_code', '==', company_code).get();
  const deptsSnap = await companyRef.collection('Departments').get();

  const deptsMap = new Map<string, any>();
  deptsSnap.docs.forEach((doc: any) => {
    deptsMap.set(doc.id, { id: doc.id, ...doc.data() });
  });

  const evalDocsToCreate: { ref: any; data: any }[] = [];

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

      const evalRef = companyRef.collection('MboEvaluations').doc(`${periodId}_${empUid}_${deptObj.id}`);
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

      evalDocsToCreate.push({ ref: evalRef, data: evalData });
    }
  }

  // ponytail: 평가 문서 500 초과는 원자 batch 한도 때문에 CREATING→OPEN 재개 방식.
  if (evalDocsToCreate.length <= 499) {
    const periodData = {
      name,
      status: 'OPEN',
      start_date,
      end_date,
      created_by: authUid,
      created_at: new Date().toISOString(),
    };
    const firstBatch = db.batch();
    firstBatch.set(periodRef, periodData);
    for (const ev of evalDocsToCreate) {
      firstBatch.set(ev.ref, ev.data);
    }
    await firstBatch.commit();
  } else {
    const periodData = {
      name,
      status: 'CREATING',
      start_date,
      end_date,
      created_by: authUid,
      created_at: new Date().toISOString(),
    };
    const firstBatch = db.batch();
    firstBatch.set(periodRef, periodData);
    const firstBatchEvals = evalDocsToCreate.slice(0, 499);
    for (const ev of firstBatchEvals) {
      firstBatch.set(ev.ref, ev.data);
    }
    await firstBatch.commit();

    let remaining = evalDocsToCreate.slice(499);
    while (remaining.length > 0) {
      const chunk = remaining.slice(0, 500);
      remaining = remaining.slice(500);
      const nextBatch = db.batch();
      for (const ev of chunk) {
        nextBatch.set(ev.ref, ev.data);
      }
      await nextBatch.commit();
    }

    await periodRef.update({ status: 'OPEN' });
  }

  return { success: true, period_id: periodRef.id, created_evaluations_count: evalDocsToCreate.length };
}

export async function closeEvaluationPeriod(companyRef: any, authUid: string, payload: any) {
  const { period_id } = payload || {};
  if (!period_id) {
    return { error: 'period_id가 필요합니다.', status: 400 };
  }
  const periodDocRef = companyRef.collection('MboEvaluationPeriods').doc(period_id);
  const periodDoc = await periodDocRef.get();
  if (!periodDoc.exists) {
    return { error: '평가 기간을 찾을 수 없습니다.', status: 404 };
  }
  await periodDocRef.update({
    status: 'CLOSED',
    closed_at: new Date().toISOString(),
    closed_by: authUid,
  });
  return { success: true };
}
