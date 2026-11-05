import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const COMPANY_CODE_REGEX = /^[A-Za-z0-9_-]{1,64}$/;

export async function PUT(
  req: Request,
  context: { params: Promise<{ code: string }> }
): Promise<Response>;
export async function PUT(
  req: Request,
  context: { params: any }
): Promise<Response>;
export async function PUT(
  req: Request,
  { params }: { params: any }
): Promise<Response> {
  try {
    const session = await verifyAdmin(req);
    if (!session.superAdmin) {
      return createErrorResponse('AUTH_FORBIDDEN: Super admin privileges required.', 403);
    }

    const { code } = await params;
    const company_code = code;
    if (!company_code || !COMPANY_CODE_REGEX.test(company_code)) {
      return createErrorResponse('INVALID_PARAM: company_code is invalid.', 400);
    }

    const rateResult = await checkRateLimit(`rate_company_int_${session.uid}`, 20, 60);
    if (!rateResult.success) {
      return createErrorResponse('RATE_LIMIT_EXCEEDED: Too many requests.', 429);
    }

    let body: Record<string, any>;
    try {
      body = await req.json();
    } catch {
      return createErrorResponse('INVALID_JSON: Failed to parse body.', 400);
    }

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return createErrorResponse('INVALID_PAYLOAD: Body must be an object.', 400);
    }

    const now = Date.now();
    const changedFields: string[] = [];
    const auditMasked: Record<string, any> = {};

    // 1. 무역서류 파일럿 (tradeDocPilot) -> Companies/{code}/Settings/FeatureFlags
    if (typeof body.tradeDocPilot === 'boolean') {
      await adminDb
        .collection('Companies')
        .doc(company_code)
        .collection('Settings')
        .doc('FeatureFlags')
        .set({ tradeDocPilot: body.tradeDocPilot, updatedAt: now }, { merge: true });
      changedFields.push('tradeDocPilot');
      auditMasked.tradeDocPilot = body.tradeDocPilot;
    }

    // 2. 회사 루트 문서 필드: auto_ai_report_enabled, isDemoMode -> Companies/{code}
    const rootUpdates: Record<string, any> = {};
    if (typeof body.auto_ai_report_enabled === 'boolean') {
      rootUpdates.auto_ai_report_enabled = body.auto_ai_report_enabled;
      changedFields.push('auto_ai_report_enabled');
      auditMasked.auto_ai_report_enabled = body.auto_ai_report_enabled;
    }
    if (typeof body.isDemoMode === 'boolean') {
      rootUpdates.isDemoMode = body.isDemoMode;
      changedFields.push('isDemoMode');
      auditMasked.isDemoMode = body.isDemoMode;
    }
    if (Object.keys(rootUpdates).length > 0) {
      await adminDb.collection('Companies').doc(company_code).set(rootUpdates, { merge: true });
    }

    // 3. carrier_apis (DHL/FedEx) -> Companies/{code}/Settings/APIs
    if (body.carrier_apis && typeof body.carrier_apis === 'object') {
      const carrierUpdates: Record<string, any> = {};
      if (body.carrier_apis.dhl && typeof body.carrier_apis.dhl === 'object') {
        const dhl = body.carrier_apis.dhl;
        if (typeof dhl.enabled === 'boolean') {
          carrierUpdates['carrier_apis.dhl.enabled'] = dhl.enabled;
          changedFields.push('dhl.enabled');
          auditMasked['dhl.enabled'] = dhl.enabled;
        }
        if (typeof dhl.api_key === 'string' && dhl.api_key.trim().length > 0) {
          carrierUpdates['carrier_apis.dhl.api_key'] = dhl.api_key.trim();
          changedFields.push('dhl.api_key');
          auditMasked['dhl.api_key'] = `••••${dhl.api_key.trim().slice(-4)}`;
        }
      }
      if (Object.keys(carrierUpdates).length > 0) {
        await adminDb
          .collection('Companies')
          .doc(company_code)
          .collection('Settings')
          .doc('APIs')
          .set(carrierUpdates, { merge: true });
      }
    }

    await logAuditEvent('COMPANY_INTEGRATIONS_UPDATED', session, {
      company_code,
      changedFields,
      changes: auditMasked,
    });

    return NextResponse.json({
      ok: true,
      company_code,
      updated_at: now,
      changedFields,
    });
  } catch {
    return createErrorResponse('COMPANY_INTEGRATION_UPDATE_FAILED', 500);
  }
}
