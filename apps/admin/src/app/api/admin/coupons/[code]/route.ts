import { NextResponse } from 'next/server';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';

export const runtime = 'nodejs';

const updateCouponSchema = z.object({
  active: z.boolean().optional(),
  max_redemptions: z.number().int().positive().optional(),
  ends_at: z.string().optional(),
});

interface RouteParams {
  params: Promise<{ code: string }> | { code: string };
}

export async function GET(req: Request, context: RouteParams) {
  try {
    await verifyAdmin(req);
    const { code } = await Promise.resolve(context.params);
    if (!code) return createErrorResponse('INVALID_COUPON_CODE', 400);

    const cleanCode = code.trim().toUpperCase();
    const doc = await adminDb.collection('Coupons').doc(cleanCode).get();
    if (!doc.exists) {
      return createErrorResponse('COUPON_NOT_FOUND', 404);
    }

    return NextResponse.json({ success: true, coupon: { code: doc.id, ...doc.data() } });
  } catch (caught: unknown) {
    const msg = String(caught);
    if (msg.includes('AUTH_FORBIDDEN')) return createErrorResponse('AUTH_FORBIDDEN', 403);
    if (msg.includes('AUTH_')) return createErrorResponse('AUTH_UNAUTHORIZED', 401);
    return createErrorResponse('COUPON_FETCH_FAILED', 500);
  }
}

export async function PATCH(req: Request, context: RouteParams) {
  try {
    const adminSession = await verifyAdmin(req);
    if (!adminSession.superAdmin) return createErrorResponse('AUTH_FORBIDDEN: Only superAdmin can update coupons.', 403);
    const rateResult = await checkRateLimit(`admin_coupon_patch_${adminSession.uid}`, 30, 60);
    if (!rateResult.success) {
      return createErrorResponse('RATE_LIMIT_EXCEEDED', 429);
    }

    const { code } = await Promise.resolve(context.params);
    if (!code) return createErrorResponse('INVALID_COUPON_CODE', 400);

    const body = await req.json().catch(() => null);
    const parsed = updateCouponSchema.safeParse(body);
    if (!parsed.success) {
      return createErrorResponse('INVALID_UPDATE_PAYLOAD', 400);
    }

    const updates: Record<string, any> = {};
    const { active, max_redemptions, ends_at } = parsed.data;

    if (active !== undefined) updates.active = active;
    if (max_redemptions !== undefined) updates.max_redemptions = max_redemptions;
    if (ends_at !== undefined) {
      const endMs = new Date(ends_at).getTime();
      if (isNaN(endMs)) return createErrorResponse('INVALID_DATE', 400);
      updates.ends_at = ends_at;
    }

    if (Object.keys(updates).length === 0) {
      return createErrorResponse('NO_UPDATES_PROVIDED', 400);
    }

    updates.updated_at = FieldValue.serverTimestamp();
    updates.updated_by = adminSession.email;

    const cleanCode = code.trim().toUpperCase();
    const couponRef = adminDb.collection('Coupons').doc(cleanCode);
    const snap = await couponRef.get();
    if (!snap.exists) {
      return createErrorResponse('COUPON_NOT_FOUND', 404);
    }

    await couponRef.update(updates);
    await logAuditEvent('UPDATE_COUPON', adminSession, {
      code: cleanCode,
      ...updates,
    });

    return NextResponse.json({ success: true, message: 'Coupon updated' });
  } catch (caught: unknown) {
    const msg = String(caught);
    if (msg.includes('AUTH_FORBIDDEN')) return createErrorResponse('AUTH_FORBIDDEN', 403);
    if (msg.includes('AUTH_')) return createErrorResponse('AUTH_UNAUTHORIZED', 401);
    return createErrorResponse('COUPON_UPDATE_FAILED', 500);
  }
}
