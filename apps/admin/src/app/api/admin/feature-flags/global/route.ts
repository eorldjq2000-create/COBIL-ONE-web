import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { FieldValue } from 'firebase-admin/firestore';
import { GLOBAL_FLAG_KEYS, isGlobalFlagKey } from '@/lib/featureFlagKeys';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    await verifyAdmin(request);
  } catch (err: any) {
    const msg = err.message || 'AUTH_FAILED';
    const status = msg.includes('AUTH_FORBIDDEN') ? 403 : msg.includes('AUTH') ? 401 : 500;
    return createErrorResponse(msg, status);
  }

  try {
    const doc = await adminDb.collection('SystemSettings').doc('FeatureFlags').get();
    const data = doc.exists ? doc.data() || {} : {};
    const flags = Object.fromEntries(
      GLOBAL_FLAG_KEYS.map((k) => [k, Boolean(data[k])])
    );

    return NextResponse.json({
      success: true,
      flags,
    });
  } catch (error: any) {
    console.error('Error fetching global feature flags:', error);
    return createErrorResponse(error.message || 'Failed to fetch global feature flags', 500);
  }
}

export async function POST(request: NextRequest) {
  let adminSession;
  try {
    adminSession = await verifyAdmin(request);
  } catch (err: any) {
    const msg = err.message || 'AUTH_FAILED';
    const status = msg.includes('AUTH_FORBIDDEN') ? 403 : msg.includes('AUTH') ? 401 : 500;
    return createErrorResponse(msg, status);
  }

  if (!adminSession.superAdmin) {
    return createErrorResponse('AUTH_FORBIDDEN: Only superAdmin can modify global feature flags.', 403);
  }

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return createErrorResponse('INVALID_REQUEST: Request body must be an object.', 400);
    }

    const keys = Object.keys(body);
    if (keys.length !== 1) {
      return createErrorResponse('INVALID_REQUEST: Exactly one feature flag key is required.', 400);
    }

    const key = keys[0];
    if (!isGlobalFlagKey(key)) {
      return createErrorResponse(`INVALID_REQUEST: Unknown feature flag "${key}".`, 400);
    }

    const value = body[key];
    if (typeof value !== 'boolean') {
      return createErrorResponse(`INVALID_REQUEST: ${key} must be a boolean.`, 400);
    }

    const flagsRef = adminDb.collection('SystemSettings').doc('FeatureFlags');

    await flagsRef.set(
      {
        [key]: value,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    await logAuditEvent('UPDATE_GLOBAL_FEATURE_FLAGS', adminSession, {
      [key]: value,
    });

    return NextResponse.json({
      success: true,
      flags: {
        [key]: value,
      },
    });
  } catch (error: any) {
    console.error('Error updating global feature flags:', error);
    return createErrorResponse(error.message || 'Failed to update global feature flags', 500);
  }
}
