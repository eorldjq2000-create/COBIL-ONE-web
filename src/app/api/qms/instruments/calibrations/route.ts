export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { toKstDate, kstEndOfDayAfter } from '@/lib/kst';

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
      const nextDueDate = kstEndOfDayAfter(calDate, { months: intervalMonths });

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
      transaction.update(instRef, {
        lastCalibratedAt: calDate,
        nextDueAt: nextDueDate,
        updated_at: new Date(),
      });
    });

    if (notFound) {
      return NextResponse.json({ error: '해당 계측기를 찾을 수 없습니다.' }, { status: 404 });
    }

    return NextResponse.json({ success: true }, { status: 201 });
  } catch {
    return NextResponse.json({ error: '교정 이력 등록 중 오류가 발생했습니다.' }, { status: 500 });
  }
}
