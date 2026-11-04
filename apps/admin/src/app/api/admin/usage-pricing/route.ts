import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';
import { FieldValue } from 'firebase-admin/firestore';
import {
  clampUsagePricing,
  validateUsagePricingPayload,
} from '@/lib/usage/usagePricingLimits';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    await verifyAdmin(request);
  } catch (err: any) {
    const msg = err.message || 'AUTH_FAILED';
    const status = msg.includes('AUTH_FORBIDDEN') ? 403 : msg.includes('AUTH') ? 401 : 500;
    return createErrorResponse(msg, status);
  }

  try {
    const doc = await adminDb.collection('SystemConfig').doc('UsagePricing').get();
    if (!doc.exists) {
      return NextResponse.json({
        success: true,
        pricing: clampUsagePricing(null),
      });
    }

    const data = doc.data() || {};
    return NextResponse.json({
      success: true,
      pricing: clampUsagePricing(data),
      updated_at: data.updated_at ?? null,
      updated_by: data.updated_by ?? null,
    });
  } catch (error: any) {
    console.error('Error fetching usage pricing:', error);
    return createErrorResponse(error.message || 'Failed to fetch usage pricing', 500);
  }
}

export async function POST(request: NextRequest) {
  let adminSession;
  try {
    adminSession = await verifyAdmin(request);
  } catch (err: any) {
    const msg = err.message || 'AUTH_FAILED';
    const status = msg.includes('AUTH_FORBIDDEN') ? 403 : msg.includes('AUTH') ? 401 : 500;
    return createErrorResponse(msg, status);
  }

  if (!adminSession.superAdmin) {
    return createErrorResponse('AUTH_FORBIDDEN: Only superAdmin can modify usage pricing.', 403);
  }

  const rl = await checkRateLimit(`admin_usage_pricing_${adminSession.uid}`, 20, 60);
  if (!rl.success) {
    return createErrorResponse('RATE_LIMIT_EXCEEDED: Rate limit exceeded. Try again later.', 429);
  }

  try {
    const body = await request.json().catch(() => ({}));
    const validation = validateUsagePricingPayload(body);

    if (!validation.valid || !validation.validated) {
      return createErrorResponse(`INVALID_REQUEST: ${validation.errors.join('; ')}`, 400);
    }

    const docRef = adminDb.collection('SystemConfig').doc('UsagePricing');
    const updateData = {
      ...validation.validated,
      updated_at: FieldValue.serverTimestamp(),
      updated_by: adminSession.email || adminSession.uid,
    };

    await docRef.set(updateData, { merge: true });

    // 감사 로그에는 바뀐 기능·필드 이름만 남기고 값은 남기지 않음 (정본 §5 ④)
    const auditDetails = {
      features: Object.keys(validation.validated),
      fields: Object.fromEntries(
        Object.entries(validation.validated).map(([feat, fields]) => [
          feat,
          Object.keys(fields as any),
        ])
      ),
    };
    await logAuditEvent('UPDATE_USAGE_PRICING', adminSession, auditDetails);

    return NextResponse.json({
      success: true,
      pricing: validation.validated,
    });
  } catch (error: any) {
    console.error('Error saving usage pricing:', error);
    return createErrorResponse(error.message || 'Failed to save usage pricing', 500);
  }
}
