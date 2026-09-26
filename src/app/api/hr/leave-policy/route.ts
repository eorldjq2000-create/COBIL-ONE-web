import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { LeavePolicyUpdateSchema } from '@/validators/leave.schema';
import { getLeavePolicy, getLeaveBalance } from '@/services/leave/leaveBalance.service';
import { logWORMEvent } from '@/lib/audit/wormLogger';
import { FieldValue } from 'firebase-admin/firestore';
import { toKstDateString } from '@/lib/kst';

export async function GET(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const company_code = auth.userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: 'No company associated' }, { status: 400 });
    }

    const policy = await getLeavePolicy(company_code);
    return NextResponse.json(policy);
  } catch (error: any) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const { uid, userData } = auth;
    const company_code = userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: 'No company associated' }, { status: 400 });
    }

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

    // preview가 아닌 경우 실제 저장 + WORM 기록
    const hrRef = adminDb.collection('Companies').doc(company_code).collection('Settings').doc('HR');
    const currentSnap = await hrRef.get();
    const prevMode = currentSnap.data()?.leave_policy?.mode || 'OFF';

    await hrRef.set(
      {
        leave_policy: {
          mode,
          updated_at: FieldValue.serverTimestamp(),
          updated_by: uid,
        },
      },
      { merge: true }
    );

    try {
      await logWORMEvent({
        company_code,
        operator_uid: uid,
        actionType: 'UPDATE',
        targetModule: 'LeavePolicy',
        targetId: 'HR',
        reason: '연차 운영 방식 변경',
        changesBefore: { mode: prevMode },
        changesAfter: { mode },
      });
    } catch (e) {
      console.error('[WORM] LeavePolicy update log failed:', e);
    }

    return NextResponse.json({ success: true, mode });
  } catch (error: any) {
    return apiError(error);
  }
}
