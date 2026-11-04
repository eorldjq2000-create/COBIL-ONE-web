import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DEFAULT_AI_POLICY = {
  daily_token_cap_per_user: 1000,
  allowed_models: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-flash-latest'],
  max_input_chars: 8000,
};

const AiPolicyDefaultsSchema = z.object({
  daily_token_cap_per_user: z.number().int().min(0).max(10000000),
  allowed_models: z.array(z.string().min(1).max(100)).min(1),
  max_input_chars: z.number().int().min(100).max(1000000),
  monthly_company_cap: z.number().int().min(0).max(100000000).optional(),
});

export async function GET(req: NextRequest) {
  try {
    await verifyAdmin(req);
  } catch (err: any) {
    const errStr = String(err);
    const status = errStr.includes('AUTH_FORBIDDEN') ? 403 : errStr.includes('AUTH') ? 401 : 500;
    return createErrorResponse(errStr.includes('AUTH') ? 'AUTH_FAILED' : 'INTERNAL_ERROR', status);
  }

  try {
    const docSnap = await adminDb.collection('SystemConfig').doc('AiPolicyDefaults').get();
    if (!docSnap.exists) {
      return NextResponse.json({
        success: true,
        defaults: DEFAULT_AI_POLICY,
      });
    }

    const data = docSnap.data() || {};
    return NextResponse.json({
      success: true,
      defaults: {
        daily_token_cap_per_user: data.daily_token_cap_per_user ?? DEFAULT_AI_POLICY.daily_token_cap_per_user,
        allowed_models: Array.isArray(data.allowed_models) ? data.allowed_models : DEFAULT_AI_POLICY.allowed_models,
        max_input_chars: data.max_input_chars ?? DEFAULT_AI_POLICY.max_input_chars,
        ...(typeof data.monthly_company_cap === 'number' ? { monthly_company_cap: data.monthly_company_cap } : {}),
      },
    });
  } catch {
    return createErrorResponse('INTERNAL_ERROR', 500);
  }
}

export async function PUT(req: NextRequest) {
  let adminSession;
  try {
    adminSession = await verifyAdmin(req);
  } catch (err: any) {
    const errStr = String(err);
    const status = errStr.includes('AUTH_FORBIDDEN') ? 403 : errStr.includes('AUTH') ? 401 : 500;
    return createErrorResponse(errStr.includes('AUTH') ? 'AUTH_FAILED' : 'INTERNAL_ERROR', status);
  }

  if (!adminSession.superAdmin) {
    return createErrorResponse('AUTH_FORBIDDEN: Super admin privileges required.', 403);
  }

  const rateCheck = await checkRateLimit(`admin_ai_policy_defaults_${adminSession.uid}`, 20, 60);
  if (!rateCheck.success) {
    return createErrorResponse('RATE_LIMIT_EXCEEDED: Too many requests.', 429);
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return createErrorResponse('INVALID_REQUEST: Failed to parse JSON body.', 400);
  }

  const parsed = AiPolicyDefaultsSchema.safeParse(body);
  if (!parsed.success) {
    return createErrorResponse('INVALID_REQUEST: Invalid AI policy default fields.', 400);
  }

  try {
    const docRef = adminDb.collection('SystemConfig').doc('AiPolicyDefaults');
    const updateData = {
      ...parsed.data,
      updated_at: FieldValue.serverTimestamp(),
      updated_by: adminSession.email,
    };

    await docRef.set(updateData, { merge: true });

    await logAuditEvent('UPDATE_AI_POLICY_DEFAULTS', adminSession, {
      targetId: 'AiPolicyDefaults',
      ...parsed.data,
    });

    return NextResponse.json({
      success: true,
      defaults: parsed.data,
    });
  } catch {
    return createErrorResponse('INTERNAL_ERROR', 500);
  }
}
