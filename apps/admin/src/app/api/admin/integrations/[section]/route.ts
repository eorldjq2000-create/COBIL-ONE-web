import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';
import { INTEGRATION_SECTIONS, type IntegrationSectionKey } from '@/lib/integrations/registry';
import { encryptSecret, TaxCryptoError } from '@/lib/taxCrypto';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PUT(
  req: Request,
  context: { params: Promise<{ section: string }> }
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

    const { section } = await params;
    const sectionKey = section as IntegrationSectionKey;
    const sectionMeta = INTEGRATION_SECTIONS[sectionKey];
    if (!sectionMeta) {
      return createErrorResponse('INVALID_SECTION: Unknown integration section.', 400);
    }

    const rateResult = await checkRateLimit(`rate_admin_int_${session.uid}`, 20, 60);
    if (!rateResult.success) {
      return createErrorResponse('RATE_LIMIT_EXCEEDED: Too many integration update requests.', 429);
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
    const auditMasked: Record<string, string | number | boolean> = {};

    if (sectionKey === 'kill_switches') {
      const switchUpdates: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(body)) {
        if (typeof v === 'boolean') {
          switchUpdates[`kill_switches.${k}`] = v;
          changedFields.push(k);
          auditMasked[k] = v;
        }
      }
      if (changedFields.length > 0) {
        await adminDb.collection('System_Config').doc('MasterAPIs').set(switchUpdates, { merge: true });
      }
    } else if (sectionKey === 'feature_flags' || sectionKey === 'trade_doc') {
      const flagUpdates: Record<string, any> = {};
      for (const meta of sectionMeta.keys) {
        if (body[meta.key] !== undefined && typeof body[meta.key] === 'boolean') {
          flagUpdates[meta.storage.field] = body[meta.key];
          changedFields.push(meta.key);
          auditMasked[meta.key] = body[meta.key];
        }
      }
      if (changedFields.length > 0) {
        await adminDb.collection('SystemSettings').doc('FeatureFlags').set(flagUpdates, { merge: true });
      }
    } else {
      // Default: system_config/global_apis
      const updates: Record<string, any> = {};
      for (const meta of sectionMeta.keys) {
        const val = body[meta.key];
        if (val === undefined || val === null) continue;

        if (meta.secret) {
          const str = String(val).trim();
          if (str.length > 0) {
            // Secret 암호화 처리: popbill_auth_key_enc 등
            if (meta.key === 'popbill_auth_key_enc' || meta.key === 'popbill_secret') {
              try {
                updates[meta.storage.field] = encryptSecret(str, process.env);
              } catch (err: unknown) {
                if (err instanceof TaxCryptoError && err.code === 'KEY_NOT_CONFIGURED') {
                  return createErrorResponse('ENCRYPTION_KEY_NOT_CONFIGURED', 503);
                }
                return createErrorResponse('ENCRYPTION_FAILED', 500);
              }
            } else {
              updates[meta.storage.field] = str;
            }
            changedFields.push(meta.key);
            auditMasked[meta.key] = `••••${str.slice(-4)}`;
          }
        } else if (typeof val === 'boolean' || typeof val === 'string' || typeof val === 'number') {
          updates[meta.storage.field] = val;
          changedFields.push(meta.key);
          auditMasked[meta.key] = val;
        }
      }

      if (changedFields.length > 0) {
        await adminDb.collection('system_config').doc('global_apis').set(updates, { merge: true });
      }
    }

    await logAuditEvent('INTEGRATION_SECTION_UPDATED', session, {
      section: sectionKey,
      changedFields,
      changes: auditMasked,
    });

    return NextResponse.json({
      ok: true,
      updated_at: now,
      changedFields,
    });
  } catch {
    return createErrorResponse('INTEGRATION_UPDATE_FAILED', 500);
  }
}
