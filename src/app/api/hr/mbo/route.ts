import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { checkIsDirectorOrAbove } from './services/mboPermissions';
import { getMboPeriods, getMboEvaluations } from './services/mboQueryActions';
import { createEvaluationPeriod, closeEvaluationPeriod } from './services/mboPeriodActions';
import {
  submitSelfEvaluation,
  submitManagerEvaluation,
  submitExecutiveEvaluation,
} from './services/mboSubmissionActions';

/**
 * MBO API Handler
 * Actions:
 * - GET: LIST_MY_EVALUATIONS or LIST_PERIODS
 * - POST: CREATE_PERIOD, CLOSE_PERIOD, SUBMIT_SELF, SUBMIT_MANAGER, SUBMIT_EXECUTIVE
 */

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const { uid: authUid, userData } = authResult;
    const company_code = userData.company_code;

    const db = getAdminDb();
    const companyRef = db.collection('Companies').doc(company_code);

    const searchParams = req.nextUrl.searchParams;
    const type = searchParams.get('type');

    if (type === 'PERIODS') {
      const periods = await getMboPeriods(companyRef);
      return NextResponse.json({ periods });
    }

    // Default: List evaluations relevant to requesting user (or all if director/master)
    const evaluations = await getMboEvaluations(companyRef, authUid, userData);
    return NextResponse.json({ evaluations });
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
        const result = await createEvaluationPeriod(companyRef, db, company_code, authUid, payload);
        if ('error' in result) {
          return NextResponse.json({ error: result.error }, { status: result.status });
        }
        return NextResponse.json(result);
      }

      case 'CLOSE_PERIOD': {
        if (!isDirectorOrAbove) {
          return NextResponse.json({ error: '평가기간 마감 권한이 없습니다.' }, { status: 403 });
        }
        const result = await closeEvaluationPeriod(companyRef, authUid, payload);
        if ('error' in result) {
          return NextResponse.json({ error: result.error }, { status: result.status });
        }
        return NextResponse.json(result);
      }

      case 'SUBMIT_SELF': {
        const result = await submitSelfEvaluation(companyRef, authUid, payload);
        if ('error' in result) {
          return NextResponse.json({ error: result.error }, { status: result.status });
        }
        return NextResponse.json(result);
      }

      case 'SUBMIT_MANAGER': {
        const result = await submitManagerEvaluation(companyRef, authUid, payload);
        if ('error' in result) {
          return NextResponse.json({ error: result.error }, { status: result.status });
        }
        return NextResponse.json(result);
      }

      case 'SUBMIT_EXECUTIVE': {
        const result = await submitExecutiveEvaluation(companyRef, authUid, userData, payload);
        if ('error' in result) {
          return NextResponse.json({ error: result.error }, { status: result.status });
        }
        return NextResponse.json(result);
      }

      default:
        return NextResponse.json({ error: `Unknown MBO Action: ${action}` }, { status: 400 });
    }
  } catch (err: any) {
    console.error('[HR MBO POST Route Exception]', err);
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
