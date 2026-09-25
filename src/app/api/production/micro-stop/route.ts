import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.uid || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const company_code = authResult.userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: '유효한 회사 코드가 존재하지 않습니다.' }, { status: 400 });
    }

    const db = getAdminDb();
    const isMasterOrAdmin = authResult.userData.role === 'master' || authResult.userData.role === 'admin';
    const canWrite = isMasterOrAdmin || await checkWritePermission(authResult.uid, company_code, 'canWriteProduction', db);
    if (!canWrite) {
      return NextResponse.json({ error: '생산/MES 쓰기 권한이 없습니다.' }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const { equipment_id, loss_seconds, reason, occurred_at } = body;

    // 검증: equipment_id
    if (!equipment_id || typeof equipment_id !== 'string' || !equipment_id.trim()) {
      return NextResponse.json({ error: '장비 ID가 유효하지 않습니다.' }, { status: 400 });
    }

    // 검증: loss_seconds (1~86400 정수)
    if (typeof loss_seconds !== 'number' || !Number.isInteger(loss_seconds) || loss_seconds < 1 || loss_seconds > 86400) {
      return NextResponse.json({ error: '손실 시간(초)은 1초에서 86400초 사이의 정수여야 합니다.' }, { status: 400 });
    }

    // 검증: reason (1~200자)
    if (!reason || typeof reason !== 'string' || reason.trim().length < 1 || reason.trim().length > 200) {
      return NextResponse.json({ error: '정지 사유는 1자 이상 200자 이하여야 합니다.' }, { status: 400 });
    }

    // 검증: occurred_at (선택, ISO 문자열)
    let targetDate = new Date();
    if (occurred_at !== undefined && occurred_at !== null) {
      if (typeof occurred_at !== 'string' || isNaN(Date.parse(occurred_at))) {
        return NextResponse.json({ error: '발생 시각 형식이 올바르지 않습니다.' }, { status: 400 });
      }
      targetDate = new Date(occurred_at);
    }

    // 장비 존재 여부 확인 (Companies/{cc}/Equipments/{equipment_id})
    const eqDocRef = db.collection('Companies').doc(company_code).collection('Equipments').doc(equipment_id.trim());
    const eqDoc = await eqDocRef.get();
    if (!eqDoc.exists) {
      return NextResponse.json({ error: '등록된 설비를 찾을 수 없습니다.' }, { status: 400 });
    }

    const eqData = eqDoc.data();
    const equipment_name = eqData?.name || eqData?.equipment_name || equipment_id.trim();

    // KST 시각 (HH:mm) 계산 (UTC+9)
    const kstOffset = 9 * 60 * 60 * 1000;
    const kstDate = new Date(targetDate.getTime() + kstOffset);
    const hh = String(kstDate.getUTCHours()).padStart(2, '0');
    const mm = String(kstDate.getUTCMinutes()).padStart(2, '0');
    const timeStr = `${hh}:${mm}`;

    // Companies/{cc}/MicroStops 컬렉션에 저장
    const microStopRef = db.collection('Companies').doc(company_code).collection('MicroStops').doc();
    const record = {
      equipment_id: equipment_id.trim(),
      equipment_name,
      loss_seconds,
      reason: reason.trim(),
      time: timeStr,
      occurred_at: targetDate.toISOString(),
      created_at: new Date(),
      created_by: authResult.uid,
      created_by_name: authResult.userData.user_name || authResult.userData.name || '작업자',
    };

    await microStopRef.set(record);

    return NextResponse.json({
      success: true,
      id: microStopRef.id,
      ...record,
    }, { status: 200 });

  } catch (error: any) {
    return apiError(error);
  }
}
