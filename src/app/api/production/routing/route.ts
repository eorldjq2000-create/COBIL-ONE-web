import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';

export async function POST(request: NextRequest) {
  const authResult = await verifyUser(request);
  if (authResult.error || !authResult.userData) {
    return NextResponse.json(
      { error: authResult.error || 'Unauthorized' },
      { status: authResult.status || 401 }
    );
  }

  const company_code = authResult.userData.company_code;

  try {
    const { stepId, moveQty } = await request.json();

    if (!stepId || typeof moveQty !== 'number' || moveQty <= 0) {
      return NextResponse.json({ error: '유효한 stepId와 moveQty를 입력하세요.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const stepRef = adminDb.collection('Companies').doc(company_code).collection('Production_Routings').doc(stepId);

    interface ProductionRoutingStep {
      totalQty?: number;
      completedQty?: number;
      status?: string;
      [key: string]: unknown;
    }

    await adminDb.runTransaction(async (transaction) => {
      const stepDoc = await transaction.get(stepRef);
      if (!stepDoc.exists) {
        throw new Error('해당 공정 단계를 찾을 수 없습니다.');
      }

      const data = stepDoc.data() as ProductionRoutingStep | undefined;
      const totalQty = data?.totalQty || 0;
      const completedQty = data?.completedQty || 0;
      const remaining = totalQty - completedQty;

      if (moveQty > remaining) {
        throw new Error(`이동 수량이 잔여 수량(${remaining}개)을 초과할 수 없습니다.`);
      }

      const nextCompleted = completedQty + moveQty;
      const nextStatus = nextCompleted >= totalQty ? 'COMPLETED' : 'IN_PROGRESS';

      transaction.update(stepRef, {
        completedQty: nextCompleted,
        status: nextStatus,
        updated_at: FieldValue.serverTimestamp()
      });
    });

    return NextResponse.json({ success: true, message: '성공적으로 공정 수량이 이동되었습니다.' });
  } catch (error: any) {
    console.error('[API /api/production/routing POST Error]', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 400 });
  }
}
