import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CODE_REGEX = /^[A-Za-z0-9_-]{1,64}$/;
const isStr = (v: any, min: number, max: number) => typeof v === 'string' && v.length >= min && v.length <= max;

function formatApiResponse(data: Record<string, any>) {
  const w = data.weather_api || {}, b = data.bank_api || {};
  const cid = typeof b.codef_client_id === 'string' ? b.codef_client_id.trim() : '';
  return {
    weather: {
      enabled: Boolean(w.enabled),
      has_key: Boolean(w.api_key && String(w.api_key).trim().length > 0),
    },
    bank: {
      enabled: Boolean(b.enabled),
      has_client_id: cid.length > 0,
      has_client_secret: Boolean(b.codef_client_secret && String(b.codef_client_secret).trim().length > 0),
      client_id_masked: cid ? (cid.length <= 4 ? '****' : `${cid.slice(0, 4)}****`) : null,
    },
  };
}

async function validateAccessAndCompany(req: NextRequest, params: Promise<{ code: string }>) {
  let adminSession;
  try {
    adminSession = await verifyAdmin(req);
  } catch (err: any) {
    const msg = err.message || 'AUTH_FAILED';
    const status = msg.includes('AUTH_FORBIDDEN') ? 403 : msg.includes('AUTH') ? 401 : 500;
    return { errorResponse: createErrorResponse(msg, status) };
  }

  if (!adminSession.superAdmin) {
    return { errorResponse: createErrorResponse('AUTH_FORBIDDEN: Super admin privileges required.', 403) };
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

  const apisSnap = await check.companyRef!.collection('Settings').doc('APIs').get();
  return NextResponse.json(formatApiResponse(apisSnap.data() || {}));
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const check = await validateAccessAndCompany(req, params);
  if (check.errorResponse) return check.errorResponse;

  let body: any;
  try {
    body = await req.json();
  } catch {
    return createErrorResponse('INVALID_REQUEST: Failed to parse JSON body.', 400);
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return createErrorResponse('INVALID_REQUEST: Request body must be an object.', 400);
  }

  for (const k of Object.keys(body)) {
    if (k !== 'weather' && k !== 'bank' && k !== 'clear') {
      return createErrorResponse(`INVALID_REQUEST: Unknown field '${k}'.`, 400);
    }
  }

  const setData: Record<string, any> = {};
  const changedFields: string[] = [];

  if (body.weather !== undefined) {
    if (!body.weather || typeof body.weather !== 'object' || Array.isArray(body.weather)) {
      return createErrorResponse('INVALID_REQUEST: weather must be an object.', 400);
    }
    const w: Record<string, any> = {};
    for (const k of Object.keys(body.weather)) {
      if (k !== 'enabled' && k !== 'api_key') return createErrorResponse(`INVALID_REQUEST: Unknown field 'weather.${k}'.`, 400);
    }
    if (body.weather.enabled !== undefined) {
      if (typeof body.weather.enabled !== 'boolean') return createErrorResponse('INVALID_REQUEST: weather.enabled must be boolean.', 400);
      w.enabled = body.weather.enabled;
      changedFields.push('weather_api.enabled');
    }
    if (body.weather.api_key !== undefined) {
      if (!isStr(body.weather.api_key, 1, 200)) return createErrorResponse('INVALID_REQUEST: weather.api_key must be 1-200 characters.', 400);
      w.api_key = body.weather.api_key.trim();
      changedFields.push('weather_api.api_key');
    }
    if (Object.keys(w).length > 0) setData.weather_api = w;
  }

  if (body.bank !== undefined) {
    if (!body.bank || typeof body.bank !== 'object' || Array.isArray(body.bank)) {
      return createErrorResponse('INVALID_REQUEST: bank must be an object.', 400);
    }
    const b: Record<string, any> = {};
    for (const k of Object.keys(body.bank)) {
      if (k !== 'enabled' && k !== 'codef_client_id' && k !== 'codef_client_secret') {
        return createErrorResponse(`INVALID_REQUEST: Unknown field 'bank.${k}'.`, 400);
      }
    }
    if (body.bank.enabled !== undefined) {
      if (typeof body.bank.enabled !== 'boolean') return createErrorResponse('INVALID_REQUEST: bank.enabled must be boolean.', 400);
      b.enabled = body.bank.enabled;
      changedFields.push('bank_api.enabled');
    }
    if (body.bank.codef_client_id !== undefined) {
      if (!isStr(body.bank.codef_client_id, 1, 200)) return createErrorResponse('INVALID_REQUEST: bank.codef_client_id must be 1-200 characters.', 400);
      b.codef_client_id = body.bank.codef_client_id.trim();
      changedFields.push('bank_api.codef_client_id');
    }
    if (body.bank.codef_client_secret !== undefined) {
      if (!isStr(body.bank.codef_client_secret, 1, 400)) return createErrorResponse('INVALID_REQUEST: bank.codef_client_secret must be 1-400 characters.', 400);
      b.codef_client_secret = body.bank.codef_client_secret.trim();
      changedFields.push('bank_api.codef_client_secret');
    }
    if (Object.keys(b).length > 0) setData.bank_api = b;
  }

  if (body.clear !== undefined) {
    if (!Array.isArray(body.clear)) return createErrorResponse('INVALID_REQUEST: clear must be an array.', 400);
    const ALLOWED_CLEAR = new Set(['weather_api_key', 'codef_client_secret']);
    for (const item of body.clear) {
      if (!ALLOWED_CLEAR.has(item)) return createErrorResponse(`INVALID_REQUEST: Invalid clear item '${item}'.`, 400);
      if (item === 'weather_api_key') {
        setData.weather_api = { ...setData.weather_api, api_key: FieldValue.delete() };
        changedFields.push('weather_api.api_key (clear)');
      } else if (item === 'codef_client_secret') {
        setData.bank_api = { ...setData.bank_api, codef_client_secret: FieldValue.delete() };
        changedFields.push('bank_api.codef_client_secret (clear)');
      }
    }
  }

  if (changedFields.length === 0) {
    return createErrorResponse('INVALID_REQUEST: No fields to update.', 400);
  }

  const apisRef = check.companyRef!.collection('Settings').doc('APIs');
  await apisRef.set(setData, { merge: true });

  await logAuditEvent('UPDATE_COMPANY_API_KEYS', check.adminSession!, {
    targetId: check.code!,
    changed_fields: changedFields,
  });

  const updatedSnap = await apisRef.get();
  return NextResponse.json(formatApiResponse(updatedSnap.data() || {}));
}
