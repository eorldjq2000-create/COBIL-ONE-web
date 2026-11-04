import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import {
  ALLOWED_KILL_SWITCH_KEYS,
  KillSwitchKey,
  defaultSwitches,
} from '@/lib/killSwitches';

export const runtime = 'nodejs';

const ALLOWED_SET = new Set<string>(ALLOWED_KILL_SWITCH_KEYS);

function validatePutPayload(body: any): { success: true; data: { key: KillSwitchKey; enabled: boolean } } | { success: false } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { success: false };
  }
  const keys = Object.keys(body);
  if (keys.length !== 2 || !('key' in body) || !('enabled' in body)) {
    return { success: false };
  }
  if (typeof body.key !== 'string' || !ALLOWED_SET.has(body.key)) {
    return { success: false };
  }
  if (typeof body.enabled !== 'boolean') {
    return { success: false };
  }
  return {
    success: true,
    data: {
      key: body.key as KillSwitchKey,
      enabled: body.enabled,
    },
  };
}

export async function GET(req: Request) {
  try {
    const session = await verifyAdmin(req);
    if (!session.superAdmin) {
      return createErrorResponse('AUTH_FORBIDDEN: Super admin privileges required.', 403);
    }

    const docRef = adminDb.collection('System_Config').doc('MasterAPIs');
    const docSnap = await docRef.get();

    if (!docSnap.exists) {
      return NextResponse.json({
        exists: false,
        kill_switches: defaultSwitches(),
      });
    }

    const data = docSnap.data() || {};
    const existing = data.kill_switches || {};
    const switches = defaultSwitches();
    for (const key of ALLOWED_KILL_SWITCH_KEYS) {
      if (typeof existing[key] === 'boolean') {
        switches[key] = existing[key];
      }
    }

    return NextResponse.json({
      exists: true,
      kill_switches: switches,
    });
  } catch (error: any) {
    const message = error?.message || 'KILL_SWITCHES_GET_FAILED';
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

    const { key, enabled } = parseResult.data;
    const docRef = adminDb.collection('System_Config').doc('MasterAPIs');

    const { before } = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(docRef);
      let prevValue = true;
      let nextSwitches: Record<string, boolean>;

      if (!snap.exists) {
        nextSwitches = defaultSwitches();
        prevValue = true;
        nextSwitches[key] = enabled;
        tx.set(docRef, {
          kill_switches: nextSwitches,
          updated_at: FieldValue.serverTimestamp(),
          updated_by: session.email || session.uid,
        });
      } else {
        const currentData = snap.data() || {};
        const existingSwitches = currentData.kill_switches || {};
        prevValue = typeof existingSwitches[key] === 'boolean' ? existingSwitches[key] : true;
        nextSwitches = { ...existingSwitches, [key]: enabled };
        tx.set(
          docRef,
          {
            ...currentData,
            kill_switches: nextSwitches,
            updated_at: FieldValue.serverTimestamp(),
            updated_by: session.email || session.uid,
          },
          { merge: true }
        );
      }
      return { before: prevValue };
    });

    await logAuditEvent('KILL_SWITCH_UPDATE', session, {
      key,
      before,
      after: enabled,
    });

    return NextResponse.json({
      success: true,
      key,
      enabled,
    });
  } catch (error: any) {
    const message = error?.message || 'KILL_SWITCHES_PUT_FAILED';
    const status = message.includes('AUTH_FORBIDDEN') ? 403 : message.includes('AUTH') ? 401 : 500;
    return createErrorResponse(message, status);
  }
}
