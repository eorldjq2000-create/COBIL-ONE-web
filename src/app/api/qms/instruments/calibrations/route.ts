export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { toKstDate } from '@/lib/kst';
import { addMonthsClamped } from '@/lib/qms/addMonthsClamped';
import { qmsDenied } from '@/lib/qms/qmsPermission';

const createCalibrationSchema = z.object({
  instrumentId: z.string().min(1, '계측기 ID는 필수입니다.'),
  calibratedAt: z.string().min(1, '교정일자는 필수입니다.'),
  result: z.enum(['pass', 'fail', 'adjusted']),
  certificateNo: z.string().trim().optional().default(''),
  vendor: z.string().trim().optional().default(''),
  note: z.string().trim().max(500, '비고는 500자 이하이어야 합니다.').optional().default(''),
  attachmentId: z.string().trim().optional().default(''),
});

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: '인증에 실패했습니다.' }, { status: authResult.status });
    }
    const { company_code } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: '회사 코드가 누락되었습니다.' }, { status: 401 });
    }
    { const d = await qmsDenied(authResult.uid, authResult.userData, 'view'); if (d) return d; }

    const instrumentId = req.nextUrl.searchParams.get('instrumentId');
    if (!instrumentId) {
      return NextResponse.json({ error: '계측기 ID가 필요합니다.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const instRef = adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('qms_instruments')
      .doc(instrumentId);

    const instSnap = await instRef.get();
    if (!instSnap.exists) {
      return NextResponse.json({ error: '해당 계측기를 찾을 수 없습니다.' }, { status: 404 });
    }

    const calSnap = await instRef.collection('calibrations').get();
    const calibrations = calSnap.docs.map((doc) => {
      const d = doc.data();
      return {
        id: doc.id,
        ...d,
        calibratedAt: d.calibratedAt ? d.calibratedAt.toDate?.() || d.calibratedAt : null,
        created_at: d.created_at ? d.created_at.toDate?.() || d.created_at : null,
      };
    });

    calibrations.sort((a, b) => {
      const timeA = a.calibratedAt ? new Date(a.calibratedAt).getTime() : 0;
      const timeB = b.calibratedAt ? new Date(b.calibratedAt).getTime() : 0;
      return timeB - timeA;
    });

    return NextResponse.json({ success: true, calibrations });
  } catch {
    return NextResponse.json({ error: '교정 이력 조회 중 오류가 발생했습니다.' }, { status: 500 });
  }
}

function isValidRealDate(dateStr: string): boolean {
  if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  return d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function isFutureKstDate(dateStr: string): boolean {
  const nowKst = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const todayKst = `${nowKst.getUTCFullYear()}-${String(nowKst.getUTCMonth() + 1).padStart(2, '0')}-${String(nowKst.getUTCDate()).padStart(2, '0')}`;
  return dateStr > todayKst;
}

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: '인증에 실패했습니다.' }, { status: authResult.status });
    }
    const { company_code, role } = authResult.userData;
    const uid = authResult.uid;
    if (!company_code) {
      return NextResponse.json({ error: '회사 코드가 누락되었습니다.' }, { status: 401 });
    }

    if (role !== 'master') {
      return NextResponse.json({ error: '교정 이력 등록 권한이 없습니다.' }, { status: 403 });
    }

    const body = await req.json().catch(() => null);
    const parsed = createCalibrationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: '입력 파라미터가 올바르지 않습니다.' }, { status: 400 });
    }

    if (!isValidRealDate(parsed.data.calibratedAt)) {
      return NextResponse.json({ error: '올바른 실존 교정일자를 입력해 주세요.' }, { status: 400 });
    }

    if (isFutureKstDate(parsed.data.calibratedAt)) {
      return NextResponse.json({ error: '미래 일자로 교정 이력을 등록할 수 없습니다.' }, { status: 400 });
    }

    const calDate = toKstDate(parsed.data.calibratedAt);
    if (!calDate) {
      return NextResponse.json({ error: '교정일자 형식이 올바르지 않습니다.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const instRef = adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('qms_instruments')
      .doc(parsed.data.instrumentId);

    let notFound = false;

    await adminDb.runTransaction(async (transaction) => {
      const instSnap = await transaction.get(instRef);
      if (!instSnap.exists) {
        notFound = true;
        return;
      }

      const instData = instSnap.data() || {};
      const intervalMonths = typeof instData.intervalMonths === 'number' ? instData.intervalMonths : 12;
      const nextDueDate = addMonthsClamped(calDate, intervalMonths);

      const calRef = instRef.collection('calibrations').doc();
      const calData = {
        calibratedAt: calDate,
        result: parsed.data.result,
        certificateNo: parsed.data.certificateNo || null,
        vendor: parsed.data.vendor || null,
        note: parsed.data.note || null,
        attachmentId: parsed.data.attachmentId || null,
        recordedBy: uid,
        created_at: new Date(),
      };

      transaction.set(calRef, calData);

      const existingLastCal = instData.lastCalibratedAt;
      let existingLastCalTime = 0;
      if (existingLastCal) {
        if (typeof existingLastCal.toDate === 'function') existingLastCalTime = existingLastCal.toDate().getTime();
        else if (existingLastCal instanceof Date) existingLastCalTime = existingLastCal.getTime();
        else if (typeof existingLastCal.seconds === 'number') existingLastCalTime = existingLastCal.seconds * 1000;
        else if (typeof existingLastCal === 'string' || typeof existingLastCal === 'number') existingLastCalTime = new Date(existingLastCal).getTime();
        if (Number.isNaN(existingLastCalTime)) existingLastCalTime = 0;
      }

      const isNewerOrEqual = calDate.getTime() >= existingLastCalTime;

      if (isNewerOrEqual) {
        const updatePayload: Record<string, any> = {
          lastCalibratedAt: calDate,
          updated_at: new Date(),
        };

        if (instData.status !== 'retired') {
          if (parsed.data.result === 'fail') {
            updatePayload.status = 'out_of_service';
          } else {
            updatePayload.status = 'active';
          }
        }

        if (parsed.data.result !== 'fail') {
          updatePayload.nextDueAt = nextDueDate;
        }

        transaction.update(instRef, updatePayload);
      }
    });

    if (notFound) {
      return NextResponse.json({ error: '해당 계측기를 찾을 수 없습니다.' }, { status: 404 });
    }

    return NextResponse.json({ success: true }, { status: 201 });
  } catch {
    return NextResponse.json({ error: '교정 이력 등록 중 오류가 발생했습니다.' }, { status: 500 });
  }
}
