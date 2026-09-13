import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { toKstYearMonth } from '@/lib/kst';
import { getMonthlySalesActual } from '@/services/sales-snapshot.service';

const putBodySchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, '올바른 년월(YYYY-MM) 형식이 아닙니다.'),
  targetRevenue: z.number().int().min(0).max(1e12),
  note: z.string().max(200).optional(),
});

export async function GET(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const company_code = authResult.userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const monthParam = searchParams.get('month');
    const month = monthParam && monthParam.trim() ? monthParam.trim() : toKstYearMonth(new Date());

    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      return NextResponse.json({ error: '올바른 년월(YYYY-MM) 형식이 아닙니다.' }, { status: 400 });
    }

    const targetDoc = await adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('sales_targets')
      .doc(month)
      .get();

    let targetRevenue: number | null = null;
    if (targetDoc.exists) {
      const data = targetDoc.data();
      if (typeof data?.targetRevenue === 'number') {
        targetRevenue = data.targetRevenue;
      }
    }

    const actual = await getMonthlySalesActual(company_code, month);
    const actualRevenue = actual !== null && actual.amount !== null && Number.isFinite(actual.amount) ? actual.amount : null;
    const snapshotUpdatedAt = actual?.updated_at ? actual.updated_at.toISOString() : null;

    let achievementRate: number | null = null;
    if (targetRevenue !== null && targetRevenue > 0 && actualRevenue !== null) {
      achievementRate = Math.round((actualRevenue / targetRevenue) * 1000) / 10;
    }

    const resPayload: Record<string, any> = {
      month,
      targetRevenue,
      actualRevenue,
      achievementRate,
      snapshotUpdatedAt,
    };
    if (actual?.invalidSnapshot) {
      resPayload.invalidSnapshot = true;
    }

    return NextResponse.json(resPayload);
  } catch (error) {
    console.error('[API sales/targets GET error]:', error);
    return NextResponse.json({ error: '영업 목표 조회 중 오류가 발생했습니다.' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const { userData, uid } = authResult;
    const company_code = userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (userData.role !== 'master') {
      return NextResponse.json({ error: '영업 목표 설정 권한이 없습니다.' }, { status: 403 });
    }

    const rawBody = await request.json().catch(() => null);
    if (!rawBody) {
      return NextResponse.json({ error: '요청 본문이 올바르지 않습니다.' }, { status: 400 });
    }

    const parsed = putBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ error: '입력값이 올바르지 않습니다.' }, { status: 400 });
    }

    const targetRef = adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('sales_targets')
      .doc(parsed.data.month);

    const docData: Record<string, any> = {
      targetRevenue: parsed.data.targetRevenue,
      setByUid: uid || 'master',
      setAt: FieldValue.serverTimestamp(),
    };
    if (parsed.data.note !== undefined) {
      docData.note = parsed.data.note;
    }

    await targetRef.set(docData, { merge: true });

    return NextResponse.json({
      success: true,
      month: parsed.data.month,
      targetRevenue: parsed.data.targetRevenue,
    });
  } catch (error) {
    console.error('[API sales/targets PUT error]:', error);
    return NextResponse.json({ error: '영업 목표 저장 중 오류가 발생했습니다.' }, { status: 500 });
  }
}
