import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { RefundRequestBodySchema } from '@/validators/aiTokens.schema';
import { DocIdSchema } from '@/validators/budget.schema';
import { requestRefund, cancelRefund, TokenRefundError } from '@/services/tokens/tokenRefundRequest';

// SPEC §5-2: POST /api/ai/tokens/refund-requests — 환불 요청 (대표만: role === 'master')
export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { company_code, role } = authResult.userData;
    const uid = authResult.uid;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 400 });
    }

    // 대표 판정은 서버에서 role === 'master'
    const isMaster = role === 'master';
    if (!isMaster) {
      return NextResponse.json({ error: '대표만 요청할 수 있습니다' }, { status: 403 });
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
    }
    const parsed = RefundRequestBodySchema.safeParse(body);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return NextResponse.json({ error: issue ? issue.code : 'INVALID_BODY' }, { status: 400 });
    }

    const { lot_id, idempotency_key } = parsed.data;
    const db = getAdminDb();

    // INVOICED 회사 → 409 CONTRACT_TERMS (쓰기 0)
    const companySnap = await db.collection('Companies').doc(company_code).get();
    if (companySnap.data()?.token_contract_mode === 'INVOICED') {
      return NextResponse.json({ error: 'CONTRACT_TERMS' }, { status: 409 });
    }

    const result = await requestRefund(db, {
      cc: company_code,
      lot_id,
      idempotency_key,
      uid: uid!,
    });

    return NextResponse.json(result, { status: 200 });
  } catch (err: any) {
    if (err instanceof TokenRefundError || err?.statusCode) {
      const code = err.code || 'BAD_REQUEST';
      const status = err.statusCode || 400;
      return NextResponse.json({ error: code }, { status });
    }
    console.error('POST /api/ai/tokens/refund-requests error:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// SPEC §5-2: DELETE /api/ai/tokens/refund-requests?lot_id= (대표만: role === 'master')
export async function DELETE(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { company_code, role } = authResult.userData;
    const uid = authResult.uid;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 400 });
    }

    const isMaster = role === 'master';
    if (!isMaster) {
      return NextResponse.json({ error: '대표만 요청할 수 있습니다' }, { status: 403 });
    }

    const rawLotId = req.nextUrl.searchParams.get('lot_id');
    const parsedLot = DocIdSchema.safeParse(rawLotId);
    if (!parsedLot.success) {
      return NextResponse.json({ error: 'INVALID_LOT_ID' }, { status: 400 });
    }
    const lot_id = parsedLot.data;

    const db = getAdminDb();
    await cancelRefund(db, company_code, lot_id, uid!);

    return NextResponse.json({ success: true });
  } catch (err: any) {
    if (err instanceof TokenRefundError || err?.statusCode) {
      const code = err.code || 'ERROR';
      const status = err.statusCode || 400;
      return NextResponse.json({ error: code }, { status });
    }
    console.error('DELETE /api/ai/tokens/refund-requests error:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
