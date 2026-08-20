export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';

// POST /api/sales/quotes/[id]/lock - 견적서 발송/확정 시점 수정 잠금
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    const { company_code, uid } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    }

    const { id: quoteId } = await params;
    const body = await req.json().catch(() => ({}));
    const { status = 'SENT' } = body;

    const adminDb = getAdminDb();
    const quoteRef = adminDb.collection('Companies').doc(company_code).collection('Quotes').doc(quoteId);
    const snap = await quoteRef.get();

    if (!snap.exists) {
      return NextResponse.json({ error: '해당 견적서를 찾을 수 없습니다.' }, { status: 404 });
    }

    const currentData = snap.data()!;
    const lockedAt = new Date().toISOString();

    await quoteRef.set(
      {
        status, // SENT | ACCEPTED | LOCKED
        locked_at: lockedAt,
        locked_by: uid,
        updated_at: lockedAt,
      },
      { merge: true }
    );

    return NextResponse.json({
      success: true,
      id: quoteId,
      status,
      locked_at: lockedAt,
    });
  } catch (error: any) {
    return apiError(error);
  }
}
