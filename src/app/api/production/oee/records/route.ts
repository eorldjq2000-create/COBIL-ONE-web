import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { apiError } from '@/lib/apiErrorResponse';
import { toKstDateString, kstDateStringAfterDays } from '@/lib/kst';
import { calculateOEE } from '@/lib/production/oeeEngine';
import {
  validateOeeRecord,
  sumMicroStopMinutes,
  averageOee,
  MicroStopLike,
  OeeRecordLike,
} from '@/lib/production/oeeRecords';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.uid || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const company_code = authResult.userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: '유효한 회사 코드가 존재하지 않습니다.' }, { status: 400 });
    }

    const { searchParams } = new URL(request.url);
    const prefill = searchParams.get('prefill');
    const db = getAdminDb();

    if (prefill === '1') {
      const equipment_id = searchParams.get('equipment_id');
      const date = searchParams.get('date');
      if (!equipment_id || !date) {
        return NextResponse.json({ error: 'equipment_id와 date가 필요합니다.' }, { status: 400 });
      }

      const eqId = equipment_id.trim();
      const targetDate = date.trim();

      const stopsSnap = await db
        .collection('Companies')
        .doc(company_code)
        .collection('MicroStops')
        .where('equipment_id', '==', eqId)
        .get();
      const stops = stopsSnap.docs.map(d => d.data() as MicroStopLike);
      const downtime_minutes = sumMicroStopMinutes(stops, eqId, targetDate);

      const recordsSnap = await db
        .collection('Companies')
        .doc(company_code)
        .collection('OeeRecords')
        .where('equipment_id', '==', eqId)
        .get();
      const eqRecords = recordsSnap.docs.map(
        d => d.data() as { date: string; ideal_cycle_seconds?: number; planned_minutes?: number }
      );
      eqRecords.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      const lastRecord = eqRecords[0];

      return NextResponse.json({
        downtime_minutes,
        ideal_cycle_seconds: lastRecord?.ideal_cycle_seconds ?? null,
        planned_minutes: lastRecord?.planned_minutes ?? null,
      }, { status: 200 });
    }

    const daysParam = searchParams.get('days');
    let days = 7;
    if (daysParam !== null) {
      const parsed = Number(daysParam);
      if (isNaN(parsed) || !Number.isInteger(parsed) || parsed < 1 || parsed > 90) {
        return NextResponse.json({ error: 'days 파라미터는 1에서 90 사이의 정수여야 합니다.' }, { status: 400 });
      }
      days = parsed;
    }

    const startDate = kstDateStringAfterDays(-(days - 1));
    const recordsSnap = await db
      .collection('Companies')
      .doc(company_code)
      .collection('OeeRecords')
      .where('date', '>=', startDate)
      .get();

    const records = recordsSnap.docs.map(d => ({ id: d.id, ...d.data() as OeeRecordLike & { date?: string; equipment_name?: string } }));
    records.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (a.equipment_name || '').localeCompare(b.equipment_name || ''));

    const average = averageOee(records);
    return NextResponse.json({ records, average }, { status: 200 });
  } catch (error: unknown) {
    return apiError(error);
  }
}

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
    const canWrite = isMasterOrAdmin || (await checkWritePermission(authResult.uid, company_code, 'canWriteProduction', db));
    if (!canWrite) {
      return NextResponse.json({ error: '생산/MES 쓰기 권한이 없습니다.' }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const todayKst = toKstDateString();
    const errors = validateOeeRecord(body, todayKst);
    if (errors.length > 0) {
      return NextResponse.json({ error: '입력값이 올바르지 않습니다.', errors }, { status: 400 });
    }

    const eqId = String(body.equipment_id).trim();
    const eqDoc = await db.collection('Companies').doc(company_code).collection('Equipments').doc(eqId).get();
    if (!eqDoc.exists) {
      return NextResponse.json({ error: '등록된 설비를 찾을 수 없습니다.' }, { status: 404 });
    }

    const eqData = eqDoc.data();
    const equipment_name = eqData?.name || eqData?.equipment_name || eqId;

    const oeeResult = calculateOEE({
      plannedOperatingTimeMinutes: body.planned_minutes,
      downtimeMinutes: body.downtime_minutes,
      idealCycleTimeSeconds: body.ideal_cycle_seconds,
      totalPiecesProduced: body.total_pieces,
      goodPiecesProduced: body.good_pieces,
    });

    const docId = `${eqId}_${body.date}`;
    const recordRef = db.collection('Companies').doc(company_code).collection('OeeRecords').doc(docId);
    const record = {
      equipment_id: eqId,
      equipment_name,
      date: body.date,
      planned_minutes: body.planned_minutes,
      downtime_minutes: body.downtime_minutes,
      ideal_cycle_seconds: body.ideal_cycle_seconds,
      total_pieces: body.total_pieces,
      good_pieces: body.good_pieces,
      availability: oeeResult.availability,
      performance: oeeResult.performance,
      quality: oeeResult.quality,
      oee: oeeResult.oee,
      oeePercent: oeeResult.oeePercent,
      grade: oeeResult.grade,
      summary: oeeResult.summary,
      recorded_by: authResult.uid,
      recorded_at: new Date().toISOString(),
    };

    await recordRef.set(record);
    return NextResponse.json({ success: true, id: docId, ...record }, { status: 200 });
  } catch (error: unknown) {
    return apiError(error);
  }
}
