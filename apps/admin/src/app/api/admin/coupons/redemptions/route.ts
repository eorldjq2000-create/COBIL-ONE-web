import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse } from '@/lib/auth/verifyAdmin';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  try {
    await verifyAdmin(req);
    const { searchParams } = new URL(req.url);
    const code = searchParams.get('code');
    const company_code = searchParams.get('company_code');
    const limit = Math.min(200, Math.max(1, Number(searchParams.get('limit') || 50)));

    let query: any = adminDb.collection('CouponRedemptions').orderBy('redeemed_at', 'desc');

    if (code) {
      query = query.where('coupon_code', '==', code.trim().toUpperCase());
    }
    if (company_code) {
      query = query.where('company_code', '==', company_code.trim());
    }

    const snap = await query.limit(limit).get();
    const redemptions = snap.docs.map((doc: any) => ({
      id: doc.id,
      ...doc.data(),
    }));

    return NextResponse.json({ success: true, redemptions });
  } catch (caught: unknown) {
    const msg = String(caught);
    if (msg.includes('AUTH_FORBIDDEN')) return createErrorResponse('AUTH_FORBIDDEN', 403);
    if (msg.includes('AUTH_')) return createErrorResponse('AUTH_UNAUTHORIZED', 401);
    return createErrorResponse('REDEMPTION_LIST_FAILED', 500);
  }
}
