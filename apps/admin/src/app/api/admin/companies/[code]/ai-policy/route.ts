import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';
import { formatKstDate } from '@/lib/kst';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CODE_REGEX = /^[A-Za-z0-9_-]{1,64}$/;

const DEFAULT_POLICY = {
  daily_token_cap_per_user: 1000,
  allowed_models: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-flash-latest'],
  max_input_chars: 8000,
};

const AiPolicySchema = z.object({
  daily_token_cap_per_user: z.number().int().min(0).max(10000000),
  allowed_models: z.array(z.string().min(1).max(100)).min(1),
  max_input_chars: z.number().int().min(100).max(1000000),
  monthly_company_cap: z.number().int().min(0).max(100000000).optional(),
});

async function validateAccessAndCompany(req: NextRequest, params: Promise<{ code: string }>) {
  let adminSession;
  try {
    adminSession = await verifyAdmin(req);
  } catch (err: any) {
    const errStr = String(err);
    const status = errStr.includes('AUTH_FORBIDDEN') ? 403 : errStr.includes('AUTH') ? 401 : 500;
    return { errorResponse: createErrorResponse(errStr.includes('AUTH') ? 'AUTH_FAILED' : 'INTERNAL_ERROR', status) };
  }

  const { code } = await params;
  if (!code || !CODE_REGEX.test(code)) {
    return { errorResponse: createErrorResponse('INVALID_REQUEST: Invalid company code.', 400) };
  }

  const companyRef = adminDb.collection('Companies').doc(code);
  const companySnap = await companyRef.get();
  if (!companySnap.exists) {
    return { errorResponse: createErrorResponse('NOT_FOUND: Company does not exist.', 404) };
  }

  return { adminSession, code, companyRef };
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const check = await validateAccessAndCompany(req, params);
  if (check.errorResponse) return check.errorResponse;

  try {
    const policySnap = await check.companyRef!.collection('Settings').doc('ai_policy').get();
    let policyData = policySnap.exists ? policySnap.data() : null;

    if (!policyData) {
      try {
        const defaultSnap = await adminDb.collection('SystemConfig').doc('AiPolicyDefaults').get();
        if (defaultSnap.exists) policyData = defaultSnap.data();
      } catch {
        // SystemConfig 조회 불가 시 하드코딩 기본값
      }
    }

    const effectivePolicy = {
      daily_token_cap_per_user: policyData?.daily_token_cap_per_user ?? DEFAULT_POLICY.daily_token_cap_per_user,
      allowed_models: Array.isArray(policyData?.allowed_models) ? policyData.allowed_models : DEFAULT_POLICY.allowed_models,
      max_input_chars: policyData?.max_input_chars ?? DEFAULT_POLICY.max_input_chars,
      ...(typeof policyData?.monthly_company_cap === 'number' ? { monthly_company_cap: policyData.monthly_company_cap } : {}),
    };

    let todayUsage = 0;
    try {
      const todayKey = formatKstDate(new Date()).replace(/-/g, '');
      const usageSnap = await adminDb.collection('AiUsage')
        .where('company_code', '==', check.code!)
        .where('date', '==', todayKey)
        .get();

      if (usageSnap && Array.isArray(usageSnap.docs)) {
        for (const doc of usageSnap.docs) {
          todayUsage += Number(doc.data()?.tokens) || 0;
        }
      }
    } catch {
      // 사용량 조회 에러 시 0으로 폴백
    }

    return NextResponse.json({
      success: true,
      policy: effectivePolicy,
      today_usage: todayUsage,
    });
  } catch {
    return createErrorResponse('INTERNAL_ERROR', 500);
  }
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const check = await validateAccessAndCompany(req, params);
  if (check.errorResponse) return check.errorResponse;

  const rateCheck = await checkRateLimit(`admin_company_ai_policy_${check.adminSession!.uid}`, 30, 60);
  if (!rateCheck.success) {
    return createErrorResponse('RATE_LIMIT_EXCEEDED: Too many requests.', 429);
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return createErrorResponse('INVALID_REQUEST: Failed to parse JSON body.', 400);
  }

  const parsed = AiPolicySchema.safeParse(body);
  if (!parsed.success) {
    return createErrorResponse('INVALID_REQUEST: Invalid AI policy fields.', 400);
  }

  try {
    const policyRef = check.companyRef!.collection('Settings').doc('ai_policy');
    const updateData = {
      ...parsed.data,
      updated_at: FieldValue.serverTimestamp(),
      updated_by: check.adminSession!.email,
    };

    await policyRef.set(updateData, { merge: true });

    await logAuditEvent('UPDATE_COMPANY_AI_POLICY', check.adminSession!, {
      targetId: check.code!,
      ...parsed.data,
    });

    return NextResponse.json({
      success: true,
      policy: parsed.data,
    });
  } catch {
    return createErrorResponse('INTERNAL_ERROR', 500);
  }
}
