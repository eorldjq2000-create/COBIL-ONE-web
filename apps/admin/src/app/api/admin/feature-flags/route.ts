import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { isCompanyFlagKey, type CompanyFlagKey } from '@/lib/featureFlagKeys';

export const runtime = 'nodejs';

const COMPANY_CODE_REGEX = /^[A-Za-z0-9_-]{1,64}$/;

function validatePutPayload(body: unknown): {
  success: true;
  data: { company_code: string; flag: CompanyFlagKey; value: boolean };
} | { success: false } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { success: false };
  }
  const keys = Object.keys(body);
  if (keys.length !== 2) {
    return { success: false };
  }
  if (!keys.includes('company_code')) {
    return { success: false };
  }
  const otherKey = keys.find((k) => k !== 'company_code');
  if (!isCompanyFlagKey(otherKey)) {
    return { success: false };
  }
  const rec = body as Record<string, unknown>;
  const company_code = rec.company_code;
  const value = rec[otherKey];

  if (typeof company_code !== 'string' || !COMPANY_CODE_REGEX.test(company_code)) {
    return { success: false };
  }
  if (typeof value !== 'boolean') {
    return { success: false };
  }
  return {
    success: true,
    data: { company_code, flag: otherKey, value },
  };
}

export async function GET(req: Request) {
  try {
    await verifyAdmin(req);

    const { searchParams } = new URL(req.url);
    const company_code = searchParams.get('company_code');

    if (!company_code || !COMPANY_CODE_REGEX.test(company_code)) {
      return createErrorResponse('INVALID_PARAM: company_code is invalid.', 400);
    }

    const flagParam = searchParams.get('flag');
    let flag: CompanyFlagKey = 'isDemoMode';
    if (flagParam !== null) {
      if (!isCompanyFlagKey(flagParam)) {
        return createErrorResponse('INVALID_PARAM: Invalid feature flag.', 400);
      }
      flag = flagParam;
    }

    const docSnap = await adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('Settings')
      .doc('FeatureFlags')
      .get();

    const val = docSnap.exists ? Boolean(docSnap.data()?.[flag]) : false;
    return NextResponse.json({ [flag]: val });
  } catch (error: unknown) {
    const err = error as { message?: string };
    const message = err?.message || 'FEATURE_FLAGS_GET_FAILED';
    const status = message.includes('AUTH_FORBIDDEN') ? 403 : message.includes('AUTH') ? 401 : 500;
    return createErrorResponse(message, status);
  }
}

export async function PUT(req: Request) {
  try {
    const session = await verifyAdmin(req);
    if (!session.superAdmin) {
      return createErrorResponse('AUTH_FORBIDDEN: Super admin privileges required.', 403);
    }

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return createErrorResponse('INVALID_JSON: Failed to parse request body.', 400);
    }

    const parseResult = validatePutPayload(rawBody);
    if (!parseResult.success) {
      return createErrorResponse('INVALID_PAYLOAD: Strict schema validation failed.', 400);
    }

    const { company_code, flag, value } = parseResult.data;

    const companySnap = await adminDb.collection('Companies').doc(company_code).get();
    if (!companySnap.exists) {
      return createErrorResponse('NOT_FOUND: Company not found.', 404);
    }

    await adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('Settings')
      .doc('FeatureFlags')
      .set({ [flag]: value }, { merge: true });

    const auditAction = flag === 'docAiPilot' ? 'SET_COMPANY_DOC_AI_PILOT' : 'SET_COMPANY_DEMO_MODE';
    await logAuditEvent(auditAction, session, {
      targetId: `Companies/${company_code}/Settings/FeatureFlags`,
      [flag]: value,
    });

    return NextResponse.json({ ok: true, company_code, [flag]: value });
  } catch (error: unknown) {
    const err = error as { message?: string };
    const message = err?.message || 'FEATURE_FLAGS_PUT_FAILED';
    const status = message.includes('AUTH_FORBIDDEN') ? 403 : message.includes('AUTH') ? 401 : 500;
    return createErrorResponse(message, status);
  }
}
