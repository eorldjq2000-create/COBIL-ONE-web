import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';
import { touchesParcelConfig, validateParcelConfig } from '@/lib/parcelConfigPolicy';
import { NON_SECRET, maskConfigData } from '@/lib/systemConfigFields';
import { touchesEdiRelay, validateEdiRelayConfig } from '@/lib/ediRelayPolicy';
import { findPopbillFields } from '@/lib/popbillConfig';
import { docAiRouteGuard } from '@/lib/docAiConfigPolicy';

export const runtime = 'nodejs';
const ALLOWED_DOCS = new Set(['global_apis', 'dashboard_apis']);
const VALID_CODEF_ENVS = new Set(['sandbox', 'demo', 'production']);
const INTEGRATION_LIMIT_RULES: Record<string, { min: number; max: number }> = {
  public_api_max_keys: { min: 1, max: 10 },
  public_api_daily_requests: { min: 50, max: 100000 },
  public_api_daily_reads: { min: 500, max: 1000000 },
  public_api_per_minute: { min: 10, max: 600 },
  public_api_max_key_days: { min: 30, max: 730 },
  webhook_max_endpoints: { min: 1, max: 10 },
};

export async function GET(req: Request) {
  try {
    await verifyAdmin(req);
    const { searchParams } = new URL(req.url);
    const docId = searchParams.get('docId');
    if (!docId || !ALLOWED_DOCS.has(docId)) {
      return createErrorResponse('INVALID_DOC_ID: docId must be either global_apis or dashboard_apis.', 400);
    }
    const docSnap = await adminDb.collection('system_config').doc(docId).get();
    if (!docSnap.exists) return NextResponse.json({});
    return NextResponse.json(maskConfigData(docSnap.data() || {}));
  } catch (error: any) {
    const msg = error?.message || 'SYSTEM_CONFIG_GET_FAILED';
    const status = msg.includes('AUTH_FORBIDDEN') ? 403 : msg.includes('AUTH') ? 401 : 400;
    return createErrorResponse(msg, status);
  }
}

export async function POST(req: Request) {
  try {
    const adminSession = await verifyAdmin(req);
    const rateLimit = await checkRateLimit(`admin_sys_config_${adminSession.uid}`, 30, 3600);
    if (!rateLimit.success) {
      return NextResponse.json({ error: 'RATE_LIMIT_EXCEEDED', limit: rateLimit.limit }, { status: 429 });
    }
    let body: any;
    try { body = await req.json(); } catch {
      return createErrorResponse('INVALID_JSON: Failed to parse request body.', 400);
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return createErrorResponse('INVALID_BODY: Request body must be an object.', 400);
    }
    const { searchParams } = new URL(req.url);
    const docId = body.docId || searchParams.get('docId');
    if (!docId || !ALLOWED_DOCS.has(docId)) {
      return createErrorResponse('INVALID_DOC_ID: docId must be either global_apis or dashboard_apis.', 400);
    }
    let clearFieldsList: string[] = [];
    if ('clearFields' in body) {
      if (!Array.isArray(body.clearFields) || !body.clearFields.every((f: any) => typeof f === 'string')) {
        return createErrorResponse('INVALID_CLEAR_FIELDS: clearFields must be an array of strings.', 400);
      }
      for (const field of body.clearFields) {
        if (NON_SECRET.has(field)) {
          return createErrorResponse(`CANNOT_CLEAR_NON_SECRET: Field "${field}" cannot be cleared.`, 400);
        }
      }
      clearFieldsList = body.clearFields;
    }
    const rawPayload = body.data && typeof body.data === 'object' && !Array.isArray(body.data) ? body.data : body;
    if (findPopbillFields(rawPayload, clearFieldsList).length > 0) {
      return createErrorResponse('USE_POPBILL_ENDPOINT: Use /api/admin/popbill endpoints for popbill settings.', 400);
    }

    const hasCodefField =
      clearFieldsList.some((f) => f.startsWith('codef_')) ||
      Object.keys(rawPayload).some((k) => k !== 'docId' && k !== 'clearFields' && k.startsWith('codef_'));
    if (hasCodefField && !adminSession.superAdmin) {
      return createErrorResponse('AUTH_FORBIDDEN: Super admin privileges required for CODEF configuration.', 403);
    }

    const isIntegrationLimit = (k: string) => k in INTEGRATION_LIMIT_RULES;
    const hasIntegrationField =
      clearFieldsList.some(isIntegrationLimit) ||
      Object.keys(rawPayload).some((k) => k !== 'docId' && k !== 'clearFields' && isIntegrationLimit(k));
    if (hasIntegrationField && !adminSession.superAdmin) {
      return createErrorResponse('AUTH_FORBIDDEN: Super admin privileges required for integration limits.', 403);
    }

    const docAiBlock = docAiRouteGuard(rawPayload, clearFieldsList, adminSession.superAdmin === true);
    if (docAiBlock) return createErrorResponse(docAiBlock.message, docAiBlock.status);
    if (touchesParcelConfig(rawPayload, clearFieldsList) && !adminSession.superAdmin) {
      return createErrorResponse('AUTH_FORBIDDEN: Super admin privileges required for parcel configuration.', 403);
    }

    if (touchesEdiRelay(rawPayload, clearFieldsList) && !adminSession.superAdmin) {
      return createErrorResponse('AUTH_FORBIDDEN: Super admin privileges required for EDI relay configuration.', 403);
    }

    // Integration Limits Validation
    for (const [k, r] of Object.entries(INTEGRATION_LIMIT_RULES)) {
      if (k in rawPayload) {
        const val = rawPayload[k];
        if (typeof val !== 'number' || !Number.isInteger(val) || val < r.min || val > r.max) {
          return createErrorResponse(
            `INVALID_INTEGRATION_LIMIT: ${k} must be an integer between ${r.min} and ${r.max}.`,
            400
          );
        }
      }
    }

    // CODEF Validation
    if ('codef_env' in rawPayload && !VALID_CODEF_ENVS.has(rawPayload.codef_env)) {
      return createErrorResponse('INVALID_CODEF_ENV: codef_env must be sandbox, demo, or production.', 400);
    }
    if ('codef_card_daily_sync_limit' in rawPayload) {
      const limit = rawPayload.codef_card_daily_sync_limit;
      if (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > 100) {
        return createErrorResponse('INVALID_CODEF_DAILY_LIMIT: Limit must be an integer between 1 and 100.', 400);
      }
    }
    if ('codef_public_key' in rawPayload) {
      const pk = rawPayload.codef_public_key;
      if (typeof pk === 'string' && pk.length > 4000) {
        return createErrorResponse('INVALID_CODEF_PUBLIC_KEY: codef_public_key must be at most 4000 characters.', 400);
      }
    }

    const ediRelay = validateEdiRelayConfig(rawPayload);
    if (!ediRelay.ok) {
      return createErrorResponse(
        ediRelay.reason ? `${ediRelay.code}: ${ediRelay.reason}` : `${ediRelay.code}: invalid value`,
        400
      );
    }

    if (touchesParcelConfig(rawPayload, clearFieldsList)) {
      const curDoc = await adminDb.collection('system_config').doc(docId).get();
      const val = validateParcelConfig(rawPayload, curDoc.data() || {}, clearFieldsList);
      if (val.ok === false) return createErrorResponse(val.code, 400);
    }

    const updatePayload: Record<string, any> = {};
    const skippedFields: string[] = [];
    const savedFields: string[] = [];
    const clearedFields: string[] = [];

    for (const field of clearFieldsList) {
      updatePayload[field] = FieldValue.delete();
      clearedFields.push(field);
    }

    for (const [key, value] of Object.entries(rawPayload)) {
      if (key === 'docId' || key === 'clearFields') continue;
      if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
        if ('__masked' in value || (value as any).__masked === true) {
          skippedFields.push(key);
          continue;
        }
        return createErrorResponse(`INVALID_FIELD_TYPE: Field "${key}" has invalid object type.`, 400);
      }

      if (NON_SECRET.has(key)) {
        updatePayload[key] = value;
        savedFields.push(key);
      } else {
        if ((typeof value === 'string' && value.trim() === '') || (Array.isArray(value) && value.length === 0)) {
          skippedFields.push(key);
          continue;
        }
        updatePayload[key] = typeof value === 'string' ? value.trim() : value;
        savedFields.push(key);
      }
    }

    if (Object.keys(updatePayload).length > 0) {
      await adminDb.collection('system_config').doc(docId).set(updatePayload, { merge: true });
    }

    await logAuditEvent('SYSTEM_CONFIG_UPDATED', adminSession, {
      docId, updatedFields: savedFields, skippedFields, clearedFields,
    });

    return NextResponse.json({ success: true, docId, updatedFields: savedFields, skippedFields, clearedFields });
  } catch (error: any) {
    const msg = error?.message || 'SYSTEM_CONFIG_UPDATE_FAILED';
    const status = msg.includes('AUTH_FORBIDDEN') ? 403 : msg.includes('AUTH') ? 401 : 400;
    return createErrorResponse(msg, status);
  }
}

export const PUT = POST;
