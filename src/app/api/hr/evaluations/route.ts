import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser, AppUserData } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';

export type EvaluatorType = 'PEER' | 'MANAGER' | 'SELF';
const ALLOWED_EVALUATOR_TYPES = new Set<string>(['PEER', 'MANAGER', 'SELF']);

interface UserWithCustomPerms extends AppUserData {
  custom_permissions?: {
    canViewEvaluations?: boolean;
  };
}

function hasHrEvaluationAccess(userData?: AppUserData | null): boolean {
  if (!userData) return false;
  if (userData.role === 'master') return true;
  if (userData.rank === '이사' || userData.rank === '대표') return true;
  return (userData as UserWithCustomPerms).custom_permissions?.canViewEvaluations === true;
}

function isValidScore(val: unknown): val is number {
  return typeof val === 'number' && Number.isInteger(val) && val >= 0 && val <= 50;
}

function formatIsoTimestamp(val: unknown): string | null {
  if (!val) return null;
  if (typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (val instanceof Date) {
    return val.toISOString();
  }
  if (typeof val === 'string') {
    return val;
  }
  return null;
}

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData?.company_code) {
      return NextResponse.json({ error: authResult.error || '인증이 필요합니다.' }, { status: authResult.status || 401 });
    }

    const { userData } = authResult;
    if (!hasHrEvaluationAccess(userData)) {
      return NextResponse.json({ error: '인사평가를 볼 권한이 없습니다.' }, { status: 403 });
    }

    const company_code = userData.company_code;
    const db = getAdminDb();

    const usersSnap = await db.collection('Users').where('company_code', '==', company_code).get();
    const activeStaffDocs = usersSnap.docs.filter((doc) => {
      const data = doc.data();
      if (data.is_approved === false) return false;
      if (data.is_withdrawn === true || data.status === 'WITHDRAWN') return false;
      return true;
    });

    const evalsSnap = await db.collection('Companies').doc(company_code).collection('HrEvaluations').get();
    const evalMap = new Map<string, FirebaseFirestore.DocumentData>();
    evalsSnap.docs.forEach((d) => evalMap.set(d.id, d.data()));

    const items = activeStaffDocs.map((uDoc) => {
      const uData = uDoc.data();
      const workerUid = uDoc.id;
      const workerName = (uData.user_name || uData.name || '') as string;
      const rank = (uData.rank || '') as string;
      const ev = evalMap.get(workerUid);

      return {
        workerUid,
        workerName,
        rank,
        achievementScore: typeof ev?.achievementScore === 'number' ? ev.achievementScore : null,
        competencyScore: typeof ev?.competencyScore === 'number' ? ev.competencyScore : null,
        evaluatorType: typeof ev?.evaluatorType === 'string' ? ev.evaluatorType : null,
        evaluatorName: typeof ev?.evaluatorName === 'string' ? ev.evaluatorName : null,
        updated_at: formatIsoTimestamp(ev?.updated_at),
      };
    });

    return NextResponse.json({ items });
  } catch (err: unknown) {
    return apiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData?.company_code) {
      return NextResponse.json({ error: authResult.error || '인증이 필요합니다.' }, { status: authResult.status || 401 });
    }

    const { uid: authUid, userData } = authResult;
    if (!hasHrEvaluationAccess(userData)) {
      return NextResponse.json({ error: '인사평가를 볼 권한이 없습니다.' }, { status: 403 });
    }

    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: '올바른 요청 형식이 아닙니다.' }, { status: 400 });
    }

    const { workerUid, achievementScore, competencyScore, evaluatorType } = body;

    if (!workerUid || typeof workerUid !== 'string') {
      return NextResponse.json({ error: 'workerUid가 올바르지 않습니다.' }, { status: 400 });
    }

    if (!isValidScore(achievementScore) || !isValidScore(competencyScore)) {
      return NextResponse.json({ error: '점수는 0에서 50 사이의 정수여야 합니다.' }, { status: 400 });
    }

    if (typeof evaluatorType !== 'string' || !ALLOWED_EVALUATOR_TYPES.has(evaluatorType)) {
      return NextResponse.json({ error: '올바른 평가 유형이 아닙니다.' }, { status: 400 });
    }

    const company_code = userData.company_code;
    const db = getAdminDb();

    const targetUserDoc = await db.collection('Users').doc(workerUid).get();
    if (!targetUserDoc.exists) {
      return NextResponse.json({ error: '대상 직원을 찾을 수 없습니다.' }, { status: 404 });
    }

    const targetData = targetUserDoc.data();
    if (targetData?.company_code !== company_code) {
      return NextResponse.json({ error: '동일 회사 소속 직원이 아닙니다.' }, { status: 404 });
    }

    const evalRef = db.collection('Companies').doc(company_code).collection('HrEvaluations').doc(workerUid);
    await evalRef.set(
      {
        workerName: (targetData?.user_name || targetData?.name || '') as string,
        rank: (targetData?.rank || '') as string,
        achievementScore,
        competencyScore,
        evaluatorType,
        evaluatorName: (userData.user_name || userData.name || '평가자') as string,
        updated_at: FieldValue.serverTimestamp(),
        updated_by: authUid,
      },
      { merge: true }
    );

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    return apiError(err);
  }
}
