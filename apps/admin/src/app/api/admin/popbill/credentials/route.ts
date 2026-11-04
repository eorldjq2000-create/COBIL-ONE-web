import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { authorizePopbill, requireStepUp } from '@/lib/popbillGuard';
import {
  GLOBAL_APIS,
  POPBILL_FIELDS,
  validateCredentialsBody,
  needsStepUp,
  checkLiveTransition,
  normalizeMode,
} from '@/lib/popbillConfig';
import { encryptSecret, currentKeyVersion, TaxCryptoError } from '@/lib/taxCrypto';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const auth = await authorizePopbill(req, { superAdmin: true, rateKey: 'credentials' });
    if ('res' in auth) {
      return auth.res;
    }
    const session = auth.session;

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return createErrorResponse('INVALID_JSON: Failed to parse request body.', 400);
    }

    const validation = validateCredentialsBody(body);
    if (!validation.ok) {
      return createErrorResponse('INVALID_REQUEST: Invalid popbill credentials body.', 400);
    }
    const data = validation.data;

    if (needsStepUp(data)) {
      const stepUpErr = requireStepUp(session, Date.now());
      if (stepUpErr) {
        return stepUpErr;
      }
    }

    let encryptedSecret: string | undefined;
    let keyVersion: number | null = null;
    if (data.secret_key !== undefined) {
      try {
        encryptedSecret = encryptSecret(data.secret_key, process.env);
        keyVersion = currentKeyVersion(process.env);
      } catch (err: unknown) {
        if (err instanceof TaxCryptoError && err.code === 'KEY_NOT_CONFIGURED') {
          return createErrorResponse('POPBILL_KEY_ENCRYPTION_NOT_CONFIGURED', 503);
        }
        return createErrorResponse('POPBILL_UPDATE_FAILED', 500);
      }
    }

    const ref = adminDb.collection(GLOBAL_APIS.collection).doc(GLOBAL_APIS.doc);

    const txResult = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const current = snap.exists ? (snap.data() as Record<string, unknown>) : {};

      const liveErr = checkLiveTransition(data, current);
      if (liveErr) {
        return { errorResponse: createErrorResponse(liveErr, 400) };
      }

      const mode_before = normalizeMode(current.popbill_mode);
      const updateObj: Record<string, unknown> = {};

      if (data.link_id !== undefined) {
        updateObj[POPBILL_FIELDS.linkId] = data.link_id;
      }
      if (encryptedSecret !== undefined) {
        updateObj[POPBILL_FIELDS.secretEnc] = encryptedSecret;
        updateObj[POPBILL_FIELDS.keyVersion] = keyVersion;
        updateObj[POPBILL_FIELDS.legacySecret] = FieldValue.delete();
      }
      if (data.mode !== undefined) {
        updateObj[POPBILL_FIELDS.mode] = data.mode;
      }

      tx.set(ref, updateObj, { merge: true });

      const mode_after = data.mode !== undefined ? data.mode : mode_before;
      const changedFields = Object.keys(updateObj);

      return {
        changedFields,
        mode_before,
        mode_after,
        key_version: keyVersion,
      };
    });

    if ('errorResponse' in txResult) {
      return txResult.errorResponse;
    }

    await logAuditEvent('POPBILL_CREDENTIALS_UPDATED', session, {
      changedFields: txResult.changedFields,
      mode_before: txResult.mode_before,
      mode_after: txResult.mode_after,
      key_version: txResult.key_version,
    });

    return NextResponse.json(
      {
        success: true,
        changedFields: txResult.changedFields,
        mode_before: txResult.mode_before,
        mode_after: txResult.mode_after,
        key_version: txResult.key_version,
      },
      { status: 200 }
    );
  } catch {
    return createErrorResponse('POPBILL_UPDATE_FAILED', 500);
  }
}
