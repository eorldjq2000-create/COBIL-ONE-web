import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { RankWeight } from '@/constants/rankWeight';
import { calculateMboGrades } from '@/lib/hr/mboEngine';

/**
 * MBO API Handler
 * Actions:
 * - GET: LIST_MY_EVALUATIONS or LIST_PERIODS
 * - POST: CREATE_PERIOD, CLOSE_PERIOD, SUBMIT_SELF, SUBMIT_MANAGER, SUBMIT_EXECUTIVE
 */

function checkIsDirectorOrAbove(userData: any): boolean {
  const isMaster = userData.role === 'master';
  const weight = RankWeight[userData.rank as keyof typeof RankWeight] ?? 0;
  return isMaster || weight >= RankWeight['이사'];
}

function checkIsBranchManager(userData: any, branch: string): boolean {
  const weight = RankWeight[userData.rank as keyof typeof RankWeight] ?? 0;
  return weight === RankWeight['지점장'] && userData.branch === branch;
}

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const { uid: authUid, userData } = authResult;
    const company_code = userData.company_code;
    const isDirectorOrAbove = checkIsDirectorOrAbove(userData);

    const db = getAdminDb();
    const companyRef = db.collection('Companies').doc(company_code);

    const searchParams = req.nextUrl.searchParams;
    const type = searchParams.get('type');

    if (type === 'PERIODS') {
      const periodsSnap = await companyRef.collection('MboEvaluationPeriods').get();
      const periods = periodsSnap.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
      }));
      return NextResponse.json({ periods });
    }

    // Default: List evaluations relevant to requesting user (or all if director/master)
    const evalsSnap = await companyRef.collection('MboEvaluations').get();
    const allEvals = evalsSnap.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    })) as any[];

    if (isDirectorOrAbove) {
      return NextResponse.json({ evaluations: allEvals });
    }

    // Filter relevant evaluations:
    // 1) Employee is self
    // 2) Manager (head_uid matches authUid)
    // 3) Executive qualification:
    //    - executive_uid === authUid
    //    - OR (executive_uid is null AND user is branch manager of eval branch or director/above)
    const userWeight = RankWeight[userData.rank as keyof typeof RankWeight] ?? 0;
    const isBranchMgr = userWeight === RankWeight['지점장'];

    const relevantEvals = allEvals.filter((ev) => {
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

    return NextResponse.json({ evaluations: relevantEvals });
  } catch (err: any) {
    console.error('[HR MBO GET Route Exception]', err);
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const { uid: authUid, userData } = authResult;
    const company_code = userData.company_code;
    const body = await req.json();
    const { action, payload } = body;

    if (!action) {
      return NextResponse.json({ error: 'action parameter is required' }, { status: 400 });
    }

    const db = getAdminDb();
    const companyRef = db.collection('Companies').doc(company_code);
    const isDirectorOrAbove = checkIsDirectorOrAbove(userData);

    switch (action) {
      case 'CREATE_PERIOD': {
        if (!isDirectorOrAbove) {
          return NextResponse.json({ error: '평가기간 생성 권한이 없습니다. (이사 이상/master 가능)' }, { status: 403 });
        }

        const { name, start_date, end_date } = payload || {};
        if (!name || !start_date || !end_date) {
          return NextResponse.json({ error: 'name, start_date, end_date가 필요합니다.' }, { status: 400 });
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

        //전 직원 및 부서 데이터 조회하여 (직원, 소속부서) 조합마다 평가 문서 일괄 생성
        const usersSnap = await db.collection('Users').where('company_code', '==', company_code).get();
        const deptsSnap = await companyRef.collection('Departments').get();

        const deptsMap = new Map<string, any>();
        deptsSnap.docs.forEach((doc) => {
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
        return NextResponse.json({ success: true, period_id: periodRef.id, created_evaluations_count: evalCount });
      }

      case 'CLOSE_PERIOD': {
        if (!isDirectorOrAbove) {
          return NextResponse.json({ error: '평가기간 마감 권한이 없습니다.' }, { status: 403 });
        }
        const { period_id } = payload || {};
        if (!period_id) {
          return NextResponse.json({ error: 'period_id가 필요합니다.' }, { status: 400 });
        }
        await companyRef.collection('MboEvaluationPeriods').doc(period_id).update({
          status: 'CLOSED',
          closed_at: new Date().toISOString(),
          closed_by: authUid,
        });
        return NextResponse.json({ success: true });
      }

      case 'SUBMIT_SELF': {
        const { eval_id, self_score, self_comment } = payload || {};
        if (!eval_id || self_score === undefined || self_score === null) {
          return NextResponse.json({ error: 'eval_id와 self_score가 필요합니다.' }, { status: 400 });
        }
        const numericScore = Number(self_score);
        if (isNaN(numericScore) || numericScore < 0 || numericScore > 100) {
          return NextResponse.json({ error: '점수는 0~100 사이이어야 합니다.' }, { status: 400 });
        }

        const evalRef = companyRef.collection('MboEvaluations').doc(eval_id);
        const evalDoc = await evalRef.get();
        if (!evalDoc.exists) {
          return NextResponse.json({ error: '평가 항목을 찾을 수 없습니다.' }, { status: 404 });
        }
        const evalData = evalDoc.data()!;

        if (evalData.employee_uid !== authUid) {
          return NextResponse.json({ error: '본인의 평가 항목만 자가평가를 제출할 수 있습니다.' }, { status: 403 });
        }
        if (evalData.status !== 'SELF_PENDING') {
          return NextResponse.json({ error: '현재 자가평가 제출 대기 상태가 아닙니다.' }, { status: 400 });
        }

        await evalRef.update({
          self_score: numericScore,
          self_comment: self_comment || '',
          self_submitted_at: new Date().toISOString(),
          status: 'MANAGER_PENDING',
        });
        return NextResponse.json({ success: true });
      }

      case 'SUBMIT_MANAGER': {
        const { eval_id, manager_score, manager_comment } = payload || {};
        if (!eval_id || manager_score === undefined || manager_score === null) {
          return NextResponse.json({ error: 'eval_id와 manager_score가 필요합니다.' }, { status: 400 });
        }
        const numericScore = Number(manager_score);
        if (isNaN(numericScore) || numericScore < 0 || numericScore > 100) {
          return NextResponse.json({ error: '점수는 0~100 사이이어야 합니다.' }, { status: 400 });
        }

        const evalRef = companyRef.collection('MboEvaluations').doc(eval_id);
        const evalDoc = await evalRef.get();
        if (!evalDoc.exists) {
          return NextResponse.json({ error: '평가 항목을 찾을 수 없습니다.' }, { status: 404 });
        }
        const evalData = evalDoc.data()!;

        if (evalData.status !== 'MANAGER_PENDING') {
          return NextResponse.json({ error: '현재 부서장 평가 대기 상태가 아닙니다.' }, { status: 400 });
        }

        if (evalData.head_uid !== authUid) {
          return NextResponse.json({ error: '지정된 부서장만 부서장 평가를 제출할 수 있습니다.' }, { status: 403 });
        }

        await evalRef.update({
          manager_score: numericScore,
          manager_comment: manager_comment || '',
          manager_submitted_at: new Date().toISOString(),
          manager_actual_uid: authUid,
          status: 'EXECUTIVE_PENDING',
        });
        return NextResponse.json({ success: true });
      }

      case 'SUBMIT_EXECUTIVE': {
        const { eval_id, executive_score, executive_comment } = payload || {};
        if (!eval_id || executive_score === undefined || executive_score === null) {
          return NextResponse.json({ error: 'eval_id와 executive_score가 필요합니다.' }, { status: 400 });
        }
        const numericScore = Number(executive_score);
        if (isNaN(numericScore) || numericScore < 0 || numericScore > 100) {
          return NextResponse.json({ error: '점수는 0~100 사이이어야 합니다.' }, { status: 400 });
        }

        const evalRef = companyRef.collection('MboEvaluations').doc(eval_id);
        const evalDoc = await evalRef.get();
        if (!evalDoc.exists) {
          return NextResponse.json({ error: '평가 항목을 찾을 수 없습니다.' }, { status: 404 });
        }
        const evalData = evalDoc.data()!;

        if (evalData.status !== 'EXECUTIVE_PENDING') {
          return NextResponse.json({ error: '현재 임원 평가 대기 상태가 아닙니다.' }, { status: 400 });
        }

        // 임원 제출 권한 동적/스냅샷 검증
        let canSubmitExec = false;
        if (evalData.executive_uid) {
          canSubmitExec = evalData.executive_uid === authUid;
        } else {
          canSubmitExec = checkIsBranchManager(userData, evalData.branch) || checkIsDirectorOrAbove(userData);
        }

        if (!canSubmitExec) {
          return NextResponse.json({ error: '해당 부서의 임원 평가 권한이 없습니다.' }, { status: 403 });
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

        await evalRef.update({
          executive_score: numericScore,
          executive_comment: executive_comment || '',
          executive_submitted_at: new Date().toISOString(),
          executive_actual_uid: authUid,
          weighted_total_score: finalResult.weighted_total_score,
          grade: finalResult.grade,
          status: 'COMPLETED',
        });

        return NextResponse.json({
          success: true,
          weighted_total_score: finalResult.weighted_total_score,
          grade: finalResult.grade,
        });
      }

      default:
        return NextResponse.json({ error: `Unknown MBO Action: ${action}` }, { status: 400 });
    }
  } catch (err: any) {
    console.error('[HR MBO POST Route Exception]', err);
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
