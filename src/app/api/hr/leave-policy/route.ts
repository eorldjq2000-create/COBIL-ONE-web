import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { LeavePolicyUpdateSchema } from '@/validators/leave.schema';
import { getLeavePolicy, getLeaveBalance } from '@/services/leave/leaveBalance.service';
import { leaveMovedResponse } from '@/lib/hr/leaveMoved';
import { toKstDateString } from '@/lib/kst';

export async function GET(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if (auth.error) {
      return NextResponse.json({ error: auth.error }, { status: auth.status || 401 });
    }
    if (!auth.uid || !auth.userData?.company_code) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const company_code = auth.userData.company_code;
    const policy = await getLeavePolicy(company_code);
    return NextResponse.json(policy);
  } catch (error: any) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if (auth.error) {
      return NextResponse.json({ error: auth.error }, { status: auth.status || 401 });
    }
    if (!auth.uid || !auth.userData?.company_code) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { uid, userData } = auth;
    const company_code = userData.company_code;

    // 대표(master 또는 rank==='대표') 권한 확인
    const isMaster = userData.role === 'master';
    const isCeo = userData.rank === '대표';
    if (!isMaster && !isCeo) {
      return NextResponse.json({ error: '대표 권한이 필요합니다.' }, { status: 403 });
    }

    const body = await request.json();
    const parsed = LeavePolicyUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || '잘못된 요청입니다.' }, { status: 400 });
    }

    const { mode, preview } = parsed.data;
    const adminDb = getAdminDb();

    // preview: true 인 경우 저장 없이 직원별 잔여 변화 시뮬레이션 반환
    if (preview) {
      const today = toKstDateString();
      const currentPolicy = await getLeavePolicy(company_code, adminDb);
      const usersSnap = await adminDb
        .collection('Users')
        .where('company_code', '==', company_code)
        .get();

      let reducedCount = 0;
      let overusedCount = 0;
      let unchangedCount = 0;
      const items: Array<{
        uid: string;
        name: string;
        current_balance_hours: number;
        next_balance_hours: number;
        diff_hours: number;
      }> = [];

      for (const doc of usersSnap.docs) {
        const u = doc.data();
        if (u.work_type === '퇴직자') continue;

        const curBal = await getLeaveBalance(company_code, doc.id, today, {
          firestore: adminDb,
          overrideMode: currentPolicy.mode,
        });
        const nextBal = await getLeaveBalance(company_code, doc.id, today, {
          firestore: adminDb,
          overrideMode: mode,
        });

        const curAvail = curBal.annual.available_hours + curBal.monthly.available_hours;
        const nextAvail = nextBal.annual.available_hours + nextBal.monthly.available_hours;
        const diff = nextAvail - curAvail;

        if (diff < 0) reducedCount++;
        else if (diff === 0) unchangedCount++;

        if (nextAvail < 0) overusedCount++;

        items.push({
          uid: doc.id,
          name: u.name || '직원',
          current_balance_hours: curAvail,
          next_balance_hours: nextAvail,
          diff_hours: diff,
        });
      }

      return NextResponse.json({
        preview: true,
        summary: {
          reduced_count: reducedCount,
          overused_count: overusedCount,
          unchanged_count: unchangedCount,
          total_staff: items.length,
        },
        items,
      });
    }

    // 저장은 PG /api/v2/hr/leave-accrual/settings 에서 한다(PGR166). preview 는 이관 전 기록 대조용 읽기라 남긴다
    return leaveMovedResponse('/api/v2/hr/leave-accrual/settings');
  } catch (error: any) {
    return apiError(error);
  }
}
