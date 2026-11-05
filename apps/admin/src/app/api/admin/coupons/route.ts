import { NextResponse } from 'next/server';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';

export const runtime = 'nodejs';

const createCouponSchema = z.object({
  code: z.string().min(3).max(30).regex(/^[A-Za-z0-9_-]+$/),
  type: z.enum(['PERCENT', 'AMOUNT']),
  value: z.number().positive(),
  applies: z.enum(['FIRST', 'RECURRING']),
  months: z.number().int().positive().optional(),
  modules: z.array(z.string()).optional(),
  max_redemptions: z.number().int().positive(),
  per_company_limit: z.number().int().positive().default(1),
  starts_at: z.string(),
  ends_at: z.string(),
});

export async function GET(req: Request) {
  try {
    await verifyAdmin(req);
    const { searchParams } = new URL(req.url);
    const status = searchParams.get('status') || 'all';
    const limit = Math.min(200, Math.max(1, Number(searchParams.get('limit') || 100)));

    let query: any = adminDb.collection('Coupons').orderBy('created_at', 'desc');
    if (status === 'active') {
      query = query.where('active', '==', true);
    } else if (status === 'inactive') {
      query = query.where('active', '==', false);
    }

    const snap = await query.limit(limit).get();
    const coupons = snap.docs.map((doc: any) => ({
      code: doc.id,
      ...doc.data(),
    }));

    return NextResponse.json({ success: true, coupons });
  } catch (caught: unknown) {
    const msg = String(caught);
    if (msg.includes('AUTH_FORBIDDEN')) return createErrorResponse('AUTH_FORBIDDEN', 403);
    if (msg.includes('AUTH_')) return createErrorResponse('AUTH_UNAUTHORIZED', 401);
    return createErrorResponse('COUPON_LIST_FAILED', 500);
  }
}

export async function POST(req: Request) {
  try {
    const adminSession = await verifyAdmin(req);
    if (!adminSession.superAdmin) return createErrorResponse('AUTH_FORBIDDEN: Only superAdmin can create coupons.', 403);
    const rateResult = await checkRateLimit(`admin_coupon_${adminSession.uid}`, 20, 60);
    if (!rateResult.success) {
      return createErrorResponse('RATE_LIMIT_EXCEEDED', 429);
    }

    const body = await req.json().catch(() => null);
    const parsed = createCouponSchema.safeParse(body);
    if (!parsed.success) {
      return createErrorResponse('INVALID_COUPON_PAYLOAD', 400);
    }

    const data = parsed.data;
    if (data.type === 'PERCENT' && data.value > 100) {
      return createErrorResponse('INVALID_PERCENT_VALUE', 400);
    }

    const startMs = new Date(data.starts_at).getTime();
    const endMs = new Date(data.ends_at).getTime();
    if (isNaN(startMs) || isNaN(endMs) || endMs <= startMs) {
      return createErrorResponse('INVALID_DATE_RANGE', 400);
    }

    const cleanCode = data.code.trim().toUpperCase();
    const couponRef = adminDb.collection('Coupons').doc(cleanCode);
    const existing = await couponRef.get();
    if (existing.exists) {
      return createErrorResponse('COUPON_ALREADY_EXISTS', 409);
    }

    const newCoupon = {
      code: cleanCode,
      type: data.type,
      value: data.value,
      applies: data.applies,
      months: data.months ?? null,
      modules: data.modules ?? [],
      max_redemptions: data.max_redemptions,
      redemption_count: 0,
      per_company_limit: data.per_company_limit,
      starts_at: data.starts_at,
      ends_at: data.ends_at,
      active: true,
      created_by: adminSession.email,
      created_at: FieldValue.serverTimestamp(),
      updated_at: FieldValue.serverTimestamp(),
    };

    await couponRef.set(newCoupon);
    await logAuditEvent('CREATE_COUPON', adminSession, {
      code: cleanCode,
      type: data.type,
      value: data.value,
      max_redemptions: data.max_redemptions,
    });

    return NextResponse.json({ success: true, coupon: newCoupon }, { status: 201 });
  } catch (caught: unknown) {
    const msg = String(caught);
    if (msg.includes('AUTH_FORBIDDEN')) return createErrorResponse('AUTH_FORBIDDEN', 403);
    if (msg.includes('AUTH_')) return createErrorResponse('AUTH_UNAUTHORIZED', 401);
    return createErrorResponse('COUPON_CREATE_FAILED', 500);
  }
}
