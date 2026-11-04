import { NextResponse } from 'next/server';
import { getAdminApp, adminDb } from '@/lib/firebase-admin';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';

export async function POST(req: Request) {
  try {
    // 1. Enforce Admin Session Verification (Fail-Closed)
    const adminSession = await verifyAdmin(req);

    // Rate Limit Check (limit: 30 per 3600s)
    const rateLimit = await checkRateLimit(`admin_user_role_${adminSession.uid}`, 30, 3600);
    if (!rateLimit.success) {
      return NextResponse.json(
        {
          error: 'RATE_LIMIT_EXCEEDED: Too many requests. User role update limit exceeded.',
          limit: rateLimit.limit,
          remaining: rateLimit.remaining,
          reset: rateLimit.reset,
        },
        { status: 429 }
      );
    }

    // 2. Request Body Parsing & Guard
    const body = await req.json();
    const { targetUid, promote, superAdmin } = body;

    if (
      !targetUid ||
      typeof targetUid !== 'string' ||
      typeof promote !== 'boolean' ||
      (superAdmin !== undefined && typeof superAdmin !== 'boolean')
    ) {
      return createErrorResponse(
        'INVALID_REQUEST: targetUid (string) and promote (boolean) are required.',
        400
      );
    }

    // 3. Self-Demotion & Self-Lock Prevention Guards
    if (!promote && targetUid === adminSession.uid) {
      return createErrorResponse('FORBIDDEN: Cannot demote your own admin account.', 400);
    }
    if (superAdmin === false && targetUid === adminSession.uid) {
      return createErrorResponse('FORBIDDEN: Cannot revoke your own superAdmin privilege.', 400);
    }
    if (promote === true && adminSession.superAdmin !== true) {
      return createErrorResponse('FORBIDDEN: Only a super admin can grant admin privileges.', 403);
    }

    // 4. Retrieve target user document to get email and verify existence
    const userDocRef = adminDb.collection('Users').doc(targetUid);
    const userDoc = await userDocRef.get();

    if (!userDoc.exists) {
      return createErrorResponse('NOT_FOUND: Target user does not exist.', 404);
    }

    const userData = userDoc.data();
    const targetEmail = userData?.email || '';

    // 5. Atomic Batch Write for Firestore
    const batch = adminDb.batch();
    const adminDocRef = adminDb.collection('Admins').doc(targetUid);
    const isSuper = superAdmin === true;

    const currentRole = userData?.role;
    const prevRole = userData?.prev_role;
    const finalRole = promote ? 'admin' : (prevRole ?? 'user');

    if (promote) {
      batch.set(
        adminDocRef,
        {
          email: targetEmail,
          superAdmin: isSuper,
          created_at: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      const userUpdate: Record<string, any> = {
        role: 'admin',
        updated_at: FieldValue.serverTimestamp(),
      };
      if (currentRole && currentRole !== 'admin' && currentRole !== 'user') {
        userUpdate.prev_role = currentRole;
      }
      batch.update(userDocRef, userUpdate);
    } else {
      batch.delete(adminDocRef);
      const demoteUpdate: Record<string, any> = {
        role: finalRole,
        updated_at: FieldValue.serverTimestamp(),
      };
      if (prevRole) {
        demoteUpdate.prev_role = FieldValue.delete();
      }
      batch.update(userDocRef, demoteUpdate);
    }

    await batch.commit();

    // 6. Set Firebase Custom User Claims AFTER successful commit (merge existing claims)
    const app = getAdminApp();
    const auth = getAuth(app);
    const existingUser = await auth.getUser(targetUid);
    const existingClaims = existingUser.customClaims || {};
    await auth.setCustomUserClaims(targetUid, {
      ...existingClaims,
      admin: promote,
    });

    // 7. Audit Logging
    await logAuditEvent(
      promote ? 'ADMIN_PROMOTED' : 'ADMIN_DEMOTED',
      adminSession,
      {
        targetUid,
        targetEmail,
        promote,
        superAdmin: promote ? isSuper : false,
      }
    );

    return NextResponse.json({
      success: true,
      action: promote ? 'PROMOTE' : 'DEMOTE',
      targetUid,
      role: finalRole,
      ...(promote ? { superAdmin: isSuper } : {}),
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    const message = error.message || 'USER_ROLE_UPDATE_FAILED';
    const status = message.includes('AUTH_FORBIDDEN') ? 403 : message.includes('AUTH') ? 401 : 400;
    return createErrorResponse(message, status);
  }
}
