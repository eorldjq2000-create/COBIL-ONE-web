import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { RANK_PERMISSION_LEVELS, ALLOWED_PLAN_TYPES } from '@/lib/rankLevels';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED_ROLES = ['admin', 'master', 'staff', 'personal', 'user'] as const;
const ALLOWED_SUB_STATUS = ['ACTIVE', 'TRIAL', 'EXPIRED', 'CANCELED', 'FREE', 'PENDING_CANCEL'] as const;
const ALLOWED_FIELDS = new Set([
  'role',
  'is_blocked',
  'subscriptionStatus',
  'subscription_status',
  'company_code',
  'company_name',
  'planType',
  'permission_level',
  'rank',
]);

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ uid: string }> }) {
  let adminSession;
  try {
    adminSession = await verifyAdmin(request);
  } catch (err: any) {
    const msg = err.message || 'AUTH_FAILED';
    const status = msg.includes('AUTH_FORBIDDEN') ? 403 : msg.includes('AUTH') ? 401 : 500;
    return createErrorResponse(msg, status);
  }

  const { uid } = await params;
  if (!uid || typeof uid !== 'string') {
    return createErrorResponse('INVALID_REQUEST: Target uid is required.', 400);
  }

  try {
    const body = await request.json().catch(() => ({}));
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return createErrorResponse('INVALID_REQUEST: JSON body must be an object.', 400);
    }

    const keys = Object.keys(body);
    for (const key of keys) {
      if (!ALLOWED_FIELDS.has(key)) {
        return createErrorResponse(`INVALID_REQUEST: Field '${key}' is not allowed.`, 400);
      }
    }

    const updateData: Record<string, any> = {};

    if ('role' in body) {
      if (!adminSession.superAdmin) {
        return createErrorResponse('AUTH_FORBIDDEN: Only superAdmin can modify user role.', 403);
      }
      if (adminSession.uid === uid) {
        return createErrorResponse('AUTH_FORBIDDEN: Cannot modify your own role.', 403);
      }
      if (!ALLOWED_ROLES.includes(body.role)) {
        return createErrorResponse(`INVALID_REQUEST: Role must be one of [${ALLOWED_ROLES.join(', ')}].`, 400);
      }
      updateData.role = body.role;
    }

    if ('is_blocked' in body) {
      if (typeof body.is_blocked !== 'boolean') {
        return createErrorResponse('INVALID_REQUEST: is_blocked must be a boolean.', 400);
      }
      updateData.is_blocked = body.is_blocked;
    }

    if ('subscriptionStatus' in body || 'subscription_status' in body) {
      const rawStatus = body.subscriptionStatus ?? body.subscription_status;
      const statusVal = String(rawStatus).toUpperCase();
      if (!ALLOWED_SUB_STATUS.includes(statusVal as any)) {
        return createErrorResponse(`INVALID_REQUEST: subscriptionStatus must be one of [${ALLOWED_SUB_STATUS.join(', ')}].`, 400);
      }
      updateData.subscriptionStatus = statusVal;
    }

    if ('rank' in body) {
      if (typeof body.rank !== 'string' || !Object.prototype.hasOwnProperty.call(RANK_PERMISSION_LEVELS, body.rank)) {
        return createErrorResponse('INVALID_REQUEST: Invalid rank.', 400);
      }
      updateData.rank = body.rank;
      updateData.permission_level = RANK_PERMISSION_LEVELS[body.rank as keyof typeof RANK_PERMISSION_LEVELS];
    }

    if ('permission_level' in body && !('rank' in body)) {
      return createErrorResponse('INVALID_REQUEST: permission_level 은 직급에서 계산됩니다.', 400);
    }

    const userRef = adminDb.collection('Users').doc(uid);
    const userDoc = await userRef.get();
    if (!userDoc.exists) {
      return createErrorResponse('NOT_FOUND: User does not exist.', 404);
    }
    const userData = userDoc.data() || {};

    let targetCompanyDoc: any = null;
    let companyReadFailed = false;

    if ('company_code' in body) {
      if (!adminSession.superAdmin) {
        return createErrorResponse('AUTH_FORBIDDEN: Only superAdmin can modify company_code.', 403);
      }
      const prevCompanyCode = userData.company_code ?? null;
      const newCompanyCode = body.company_code ?? null;
      if (body.company_code !== null) {
        if (typeof body.company_code !== 'string' || body.company_code.length < 1 || body.company_code.length > 128) {
          return createErrorResponse('INVALID_REQUEST: Invalid company_code.', 400);
        }
        if (newCompanyCode !== prevCompanyCode) {
          try {
            targetCompanyDoc = await adminDb.collection('Companies').doc(body.company_code).get();
            if (!targetCompanyDoc.exists) {
              return createErrorResponse('INVALID_REQUEST: Company does not exist.', 400);
            }
          } catch (err: any) {
            if (err?.message?.includes('Company does not exist')) {
              return createErrorResponse('INVALID_REQUEST: Company does not exist.', 400);
            }
            companyReadFailed = true;
          }
        }
      }
      updateData.company_code = body.company_code;
    }

    if ('company_name' in body) {
      if (body.company_name !== null && (typeof body.company_name !== 'string' || body.company_name.length < 1 || body.company_name.length > 100)) {
        return createErrorResponse('INVALID_REQUEST: Invalid company_name.', 400);
      }
      if (!('company_code' in body) && !adminSession.superAdmin) {
        return createErrorResponse('AUTH_FORBIDDEN: Only superAdmin can modify company_name alone.', 403);
      }
      updateData.company_name = body.company_name;
    }

    if ('planType' in body) {
      if (body.planType !== null && (typeof body.planType !== 'string' || !ALLOWED_PLAN_TYPES.includes(body.planType as any))) {
        return createErrorResponse('INVALID_REQUEST: Invalid planType.', 400);
      }
      updateData.planType = body.planType;
    }

    if (Object.keys(updateData).length === 0) {
      return createErrorResponse('INVALID_REQUEST: No data to update.', 400);
    }

    if ('company_code' in body) {
      const prevCompanyCode = userData.company_code ?? null;
      const newCompanyCode = body.company_code ?? null;
      if (newCompanyCode !== prevCompanyCode) {
        // D-15: 회사 이동 시 옛 회사 권한 초기화
        updateData.custom_permissions = {};
        updateData.moduleAccess = {};
        updateData.dept_ids = [];
        updateData.branch = null;
        updateData.branch_id = null;
        updateData.branch_uid = null;
        updateData.allowed_branch_uids = [];
        updateData.is_approved = !(companyReadFailed || targetCompanyDoc?.data?.()?.branch_isolation === true);
      }
    }

    await userRef.update(updateData);

    const before: Record<string, any> = {};
    for (const key of Object.keys(updateData)) {
      before[key] = userData[key] !== undefined ? userData[key] : null;
    }

    await logAuditEvent('UPDATE_USER', adminSession, {
      targetUid: uid,
      before,
      after: updateData,
    });

    return NextResponse.json({ success: true, updated: updateData });
  } catch (error: any) {
    console.error('Error updating user:', error);
    return createErrorResponse('INTERNAL_ERROR: Failed to update user.', 500);
  }
}
