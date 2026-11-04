import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';

export const runtime = 'nodejs';

const COMPANY_ID_REGEX = /^[A-Za-z0-9_-]{2,64}$/;
const ALLOWED_SETTING_KEYS = new Set(['card_enabled', 'tax_invoice_enabled']);

interface CompanyApiSettings {
  card_enabled?: boolean | null;
  tax_invoice_enabled?: boolean | null;
}

type ValidationResult =
  | { success: true; data: { companyId: string; settings: CompanyApiSettings } }
  | { success: false; error: string };

function validatePostPayload(body: any): ValidationResult {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { success: false, error: 'INVALID_BODY: Request body must be an object.' };
  }

  const topKeys = Object.keys(body);
  for (const k of topKeys) {
    if (k !== 'companyId' && k !== 'settings') {
      return { success: false, error: `STRICT_VALIDATION_FAILED: Unknown key "${k}".` };
    }
  }

  if (typeof body.companyId !== 'string' || !COMPANY_ID_REGEX.test(body.companyId)) {
    return { success: false, error: 'INVALID_COMPANY_ID: Must match ^[A-Za-z0-9_-]{2,64}$.' };
  }

  if (!body.settings || typeof body.settings !== 'object' || Array.isArray(body.settings)) {
    return { success: false, error: 'INVALID_SETTINGS: settings must be an object.' };
  }

  const settingKeys = Object.keys(body.settings);
  for (const k of settingKeys) {
    if (!ALLOWED_SETTING_KEYS.has(k)) {
      return { success: false, error: `DISALLOWED_SETTING_KEY: Key "${k}" is not permitted.` };
    }
    const val = body.settings[k];
    if (typeof val !== 'boolean' && val !== null) {
      return { success: false, error: `INVALID_SETTING_TYPE: Value of "${k}" must be boolean or null.` };
    }
  }

  return {
    success: true,
    data: {
      companyId: body.companyId,
      settings: body.settings,
    },
  };
}

export async function GET(req: Request) {
  try {
    const session = await verifyAdmin(req);
    if (!session.superAdmin) {
      return createErrorResponse('AUTH_FORBIDDEN: Super admin privileges required.', 403);
    }

    const { searchParams } = new URL(req.url);
    const companyId = searchParams.get('companyId');
    if (!companyId || !COMPANY_ID_REGEX.test(companyId)) {
      return createErrorResponse('INVALID_COMPANY_ID: Must match ^[A-Za-z0-9_-]{2,64}$.', 400);
    }

    const companyDoc = await adminDb.collection('Companies').doc(companyId).get();
    if (!companyDoc.exists) {
      return createErrorResponse('COMPANY_NOT_FOUND', 404);
    }

    const configDoc = await adminDb
      .collection('Companies')
      .doc(companyId)
      .collection('config')
      .doc('apis')
      .get();

    const data = configDoc.exists ? configDoc.data() || {} : {};

    return NextResponse.json({
      card_enabled: typeof data.card_enabled === 'boolean' ? data.card_enabled : null,
      tax_invoice_enabled: typeof data.tax_invoice_enabled === 'boolean' ? data.tax_invoice_enabled : null,
    });
  } catch (error: any) {
    const message = error?.message || 'COMPANY_CONFIG_GET_FAILED';
    const status = message.includes('AUTH_FORBIDDEN') ? 403 : message.includes('AUTH') ? 401 : 500;
    return createErrorResponse(message, status);
  }
}

export async function POST(req: Request) {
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

    const validation = validatePostPayload(rawBody);
    if (validation.success === false) {
      return createErrorResponse(validation.error, 400);
    }

    const { companyId, settings } = validation.data;

    const companyDoc = await adminDb.collection('Companies').doc(companyId).get();
    if (!companyDoc.exists) {
      return createErrorResponse('COMPANY_NOT_FOUND', 404);
    }

    const configRef = adminDb
      .collection('Companies')
      .doc(companyId)
      .collection('config')
      .doc('apis');

    const configSnap = await configRef.get();
    const existing = configSnap.exists ? configSnap.data() || {} : {};
    const before: Record<string, any> = {
      card_enabled: typeof existing.card_enabled === 'boolean' ? existing.card_enabled : null,
      tax_invoice_enabled: typeof existing.tax_invoice_enabled === 'boolean' ? existing.tax_invoice_enabled : null,
    };

    const updateData: Record<string, any> = {
      updated_at: FieldValue.serverTimestamp(),
      updated_by: session.email || session.uid,
    };

    for (const [k, v] of Object.entries(settings)) {
      updateData[k] = v === null ? FieldValue.delete() : v;
    }

    await configRef.set(updateData, { merge: true });

    await logAuditEvent('COMPANY_API_TOGGLE', session, {
      companyId,
      before,
      after: settings,
    });

    return NextResponse.json({
      success: true,
      companyId,
      settings,
    });
  } catch (error: any) {
    const message = error?.message || 'COMPANY_CONFIG_POST_FAILED';
    const status = message.includes('AUTH_FORBIDDEN') ? 403 : message.includes('AUTH') ? 401 : 500;
    return createErrorResponse(message, status);
  }
}
