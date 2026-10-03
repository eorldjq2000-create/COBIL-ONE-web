import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const verifiedUserData = authResult.userData;
    const userCompanyCode = verifiedUserData.company_code;

    const body = await request.json();
    const { selectedWeek, scheduleGrid } = body;

    if (!selectedWeek || !scheduleGrid) {
      return NextResponse.json({ error: '필수 파라미터가 누락되었습니다.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const callerRole = verifiedUserData.role as string | undefined;
    const isMasterOrAdmin = callerRole === 'master' || callerRole === 'admin' || verifiedUserData.user_name === '관리자';
    if (!isMasterOrAdmin) {
      const canWrite = await checkWritePermission(authResult.uid, userCompanyCode, 'canWriteProduction', adminDb);
      if (!canWrite) {
        return NextResponse.json({ error: '근무표 작성 권한이 없습니다. (권한: canWriteProduction)' }, { status: 403 });
      }
    }

    const companyRef = adminDb.collection('Companies').doc(userCompanyCode);

    // 1. ShiftSchedules 문서에 로스터 저장
    const scheduleRef = companyRef.collection('ShiftSchedules').doc(selectedWeek);
    await scheduleRef.set({
      week_start: selectedWeek,
      grid: scheduleGrid,
      updated_at: new Date().toISOString(),
      updated_by: verifiedUserData.user_name || verifiedUserData.name || '관리자',
    }, { merge: true });

    // 2. 주차별 7일 날짜 배열 생성
    const start = new Date(selectedWeek);
    const weekDates = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d.toISOString().slice(0, 10);
    });

    // 3. 직원 목록 조회
    interface StaffUserDoc {
      uid: string;
      user_name?: string;
      name?: string;
      [key: string]: unknown;
    }

    const usersSnap = await companyRef.collection('Users').get();
    const staffDocs: StaffUserDoc[] = usersSnap.docs.map(d => ({ uid: d.id, ...d.data() }));

    const SHIFT_TIMES: Record<string, { checkIn: string; checkOut: string }> = {
      DAY: { checkIn: '09:00', checkOut: '18:00' },
      NIGHT: { checkIn: '22:00', checkOut: '06:00' },
    };

    let syncedCount = 0;

    // 4. Attendance 문서 안전 동기화 (기존 실제 출퇴근 기록 보존 - getAll & batch 처리)
    interface AttendanceTarget {
      staff: StaffUserDoc;
      dateStr: string;
      shiftType: string;
      shiftDef: { checkIn: string; checkOut: string };
      attRef: FirebaseFirestore.DocumentReference;
    }

    const targets: AttendanceTarget[] = [];
    const targetRefs: FirebaseFirestore.DocumentReference[] = [];

    for (const staff of staffDocs) {
      const userSchedule = scheduleGrid[staff.uid] || {};
      for (const dateStr of weekDates) {
        const shiftType = userSchedule[dateStr] || 'DAY';
        if (shiftType !== 'OFF') {
          const shiftDef = SHIFT_TIMES[shiftType];
          const attDocId = `${staff.uid}_${dateStr}`;
          const attRef = companyRef.collection('Attendance').doc(attDocId);
          targets.push({
            staff,
            dateStr,
            shiftType,
            shiftDef,
            attRef,
          });
          targetRefs.push(attRef);
        }
      }
    }

    if (targetRefs.length > 0) {
      // 단일 네트워크 왕복으로 대상 근태 문서 일괄 조회
      const existingSnaps = await adminDb.getAll(...targetRefs);
      const existingMap = new Map<string, FirebaseFirestore.DocumentData>();
      existingSnaps.forEach(snap => {
        if (snap.exists) {
          existingMap.set(snap.id, snap.data() || {});
        }
      });

      const BATCH_SIZE = 450;
      let currentBatch = adminDb.batch();
      let batchOpsCount = 0;

      for (const target of targets) {
        const existingData = existingMap.get(target.attRef.id);
        if (existingData) {
          // 동기화로 만든 문서(synced_from_shift === true)만 갱신 가능하며,
          // 실제 체크인(check_in)이 있거나 상태가 SCHEDULED가 아닌 문서는 절대 덮어쓰지 않는다.
          if (!existingData.synced_from_shift || (existingData.status && existingData.status !== 'SCHEDULED')) {
            continue; // 실제 출퇴근 기록 보존 (변경 0)
          }
        }

        const staffName = target.staff.user_name || target.staff.name || '직원';
        currentBatch.set(target.attRef, {
          uid: target.staff.uid,
          user_name: staffName,
          employee_name: staffName,
          date: target.dateStr,
          check_in: target.shiftDef.checkIn,
          check_out: target.shiftDef.checkOut,
          shift_type: target.shiftType,
          status: 'SCHEDULED',
          synced_from_shift: true, // 스케줄로 자동 생성된 근태임을 표기
          updated_at: new Date().toISOString(),
        }, { merge: true });

        syncedCount++;
        batchOpsCount++;

        if (batchOpsCount >= BATCH_SIZE) {
          await currentBatch.commit();
          currentBatch = adminDb.batch();
          batchOpsCount = 0;
        }
      }

      if (batchOpsCount > 0) {
        await currentBatch.commit();
      }
    }

    return NextResponse.json({
      success: true,
      message: `스케줄이 저장되었으며, ${syncedCount}건의 근태(Attendance) 스케줄 데이터가 보존/연동되었습니다.`
    });
  } catch (err: any) {
    return apiError(err);
  }
}
