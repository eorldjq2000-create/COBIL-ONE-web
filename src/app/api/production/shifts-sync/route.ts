import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';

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
    const usersSnap = await companyRef.collection('Users').get();
    const staffDocs = usersSnap.docs.map(d => ({ uid: d.id, ...d.data() }));

    const SHIFT_TIMES: Record<string, { checkIn: string; checkOut: string }> = {
      DAY: { checkIn: '09:00', checkOut: '18:00' },
      NIGHT: { checkIn: '22:00', checkOut: '06:00' },
    };

    let syncedCount = 0;

    // 4. Attendance 문서 안전 동기화 (기존 실제 출퇴근 기록 보존)
    for (const staff of staffDocs) {
      const userSchedule = scheduleGrid[staff.uid] || {};
      for (const dateStr of weekDates) {
        const shiftType = userSchedule[dateStr] || 'DAY';
        if (shiftType !== 'OFF') {
          const shiftDef = SHIFT_TIMES[shiftType];
          const attDocId = `${staff.uid}_${dateStr}`;
          const attRef = companyRef.collection('Attendance').doc(attDocId);
          const attSnap = await attRef.get();

          // 이미 실제 출퇴근이 기록되어 있고 synced_from_shift가 false인 경우 (실제 서명 출퇴근) 덮어쓰기 안 함
          if (attSnap.exists) {
            const existingData = attSnap.data();
            if (existingData?.synced_from_shift === false && existingData?.check_in && existingData?.check_out) {
              continue; // 실제 출퇴근 기록 우선 보존
            }
          }

          const staffName = (staff as any).user_name || (staff as any).name || '직원';
          await attRef.set({
            uid: staff.uid,
            user_name: staffName,
            employee_name: staffName,
            date: dateStr,
            check_in: shiftDef.checkIn,
            check_out: shiftDef.checkOut,
            shift_type: shiftType,
            status: 'PRESENT',
            synced_from_shift: true, // 스케줄로 자동 생성된 근태임을 표기
            updated_at: new Date().toISOString(),
          }, { merge: true });

          syncedCount++;
        }
      }
    }

    return NextResponse.json({
      success: true,
      message: `스케줄이 저장되었으며, ${syncedCount}건의 근태(Attendance) 스케줄 데이터가 보존/연동되었습니다.`
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}
