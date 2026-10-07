import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { apiError } from '@/lib/apiErrorResponse';
import { convertOrderRequest } from '@/lib/inventory/orderRequestConvert';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;

    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const company_code = auth.userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code not found' }, { status: 403 });
    }

    let body: any;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const { action, reason, vendorId, expectedDate } = body || {};

    if (!action || !['reject', 'cancel', 'convert'].includes(action)) {
      return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
    }

    const role = auth.userData.role as string | undefined;
    const isMasterOrAdmin = role === 'master' || role === 'admin';
    const isAdmin = isMasterOrAdmin || (await checkWritePermission(auth.uid, company_code, 'canManageWarehouse', db));

    if (action === 'convert') {
      if (!isAdmin) {
        return NextResponse.json({ error: '발주 요청 처리 권한이 없습니다.' }, { status: 403 });
      }
      const res = await convertOrderRequest({
        db,
        company_code,
        requestId: id,
        vendorId,
        expectedDate,
        uid: auth.uid,
        userBranch: auth.userData.branch
      });
      return NextResponse.json(res.body, { status: res.status });
    }

    const reqRef = db.collection('Companies').doc(company_code).collection('OrderRequests').doc(id) as FirebaseFirestore.DocumentReference;

    if (action === 'reject') {
      if (!isAdmin) {
        return NextResponse.json({ error: '발주 요청 처리 권한이 없습니다.' }, { status: 403 });
      }

      try {
        await db.runTransaction(async (tx: FirebaseFirestore.Transaction) => {
          const snap = await tx.get(reqRef);
          if (!snap.exists) {
            const err: any = new Error('NOT_FOUND');
            err.code = 'NOT_FOUND';
            throw err;
          }
          const data = snap.data()!;
          if (data.status !== 'PENDING') {
            const err: any = new Error('NOT_PENDING');
            err.code = 'NOT_PENDING';
            throw err;
          }
          tx.update(reqRef, {
            status: 'REJECTED',
            reject_reason: typeof reason === 'string' ? reason.slice(0, 200) : '',
            rejected_by: auth.uid,
            rejected_at: new Date()
          });
        });
        return NextResponse.json({ success: true }, { status: 200 });
      } catch (err: any) {
        if (err?.code === 'NOT_FOUND') {
          return NextResponse.json({ error: 'Order request not found' }, { status: 404 });
        }
        if (err?.code === 'NOT_PENDING') {
          return NextResponse.json({ error: 'NOT_PENDING' }, { status: 409 });
        }
        return apiError(err, '발주 요청 거절 처리 중 오류가 발생했습니다.', 500);
      }
    }

    if (action === 'cancel') {
      try {
        await db.runTransaction(async (tx: FirebaseFirestore.Transaction) => {
          const snap = await tx.get(reqRef);
          if (!snap.exists) {
            const err: any = new Error('NOT_FOUND');
            err.code = 'NOT_FOUND';
            throw err;
          }
          const data = snap.data()!;
          if (!isAdmin && data.created_by !== auth.uid) {
            const err: any = new Error('FORBIDDEN');
            err.code = 'FORBIDDEN';
            throw err;
          }
          if (data.status !== 'PENDING') {
            const err: any = new Error('NOT_PENDING');
            err.code = 'NOT_PENDING';
            throw err;
          }
          tx.update(reqRef, {
            status: 'CANCELED',
            canceled_by: auth.uid,
            canceled_at: new Date()
          });
        });
        return NextResponse.json({ success: true }, { status: 200 });
      } catch (err: any) {
        if (err?.code === 'NOT_FOUND') {
          return NextResponse.json({ error: 'Order request not found' }, { status: 404 });
        }
        if (err?.code === 'FORBIDDEN') {
          return NextResponse.json({ error: '발주 요청 처리 권한이 없습니다.' }, { status: 403 });
        }
        if (err?.code === 'NOT_PENDING') {
          return NextResponse.json({ error: 'NOT_PENDING' }, { status: 409 });
        }
        return apiError(err, '발주 요청 취소 처리 중 오류가 발생했습니다.', 500);
      }
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error) {
    return apiError(error, '발주 요청 처리 중 오류가 발생했습니다.', 500);
  }
}
