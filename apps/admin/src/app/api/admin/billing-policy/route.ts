import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { FieldValue } from 'firebase-admin/firestore';
import {
  DEFAULT_BILLING_POLICY,
  validateBillingPolicy,
  clampBillingPolicy,
} from '@/lib/billing/billingPolicy';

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
    const doc = await adminDb.collection('SystemConfig').doc('BillingPolicy').get();
    if (!doc.exists) {
      return NextResponse.json({
        success: true,
        policy: DEFAULT_BILLING_POLICY,
      });
    }

    const policy = clampBillingPolicy(doc.data());
    return NextResponse.json({
      success: true,
      policy,
    });
  } catch (error: any) {
    console.error('Error fetching billing policy:', error);
    return createErrorResponse(error.message || 'Failed to fetch billing policy', 500);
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
    return createErrorResponse('AUTH_FORBIDDEN: Only superAdmin can modify billing policy.', 403);
  }

  try {
    const body = await request.json().catch(() => ({}));
    const validation = validateBillingPolicy(body);

    if (!validation.valid) {
      return createErrorResponse(
        `INVALID_REQUEST: ${validation.errors.join(' ')}`,
        400
      );
    }

    const validatedData = {
      renewal_lead_days: body.renewal_lead_days,
      renewal_max_attempts: body.renewal_max_attempts,
      pre_notice_days: body.pre_notice_days,
      sla_tiers: body.sla_tiers.map((t: any) => ({
        hours: t.hours,
        days: t.days,
      })),
    };

    const policyRef = adminDb.collection('SystemConfig').doc('BillingPolicy');
    await policyRef.set(
      {
        ...validatedData,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    await logAuditEvent('UPDATE_BILLING_POLICY', adminSession, validatedData);

    return NextResponse.json({
      success: true,
      policy: validatedData,
    });
  } catch (error: any) {
    console.error('Error saving billing policy:', error);
    return createErrorResponse(error.message || 'Failed to save billing policy', 500);
  }
}
