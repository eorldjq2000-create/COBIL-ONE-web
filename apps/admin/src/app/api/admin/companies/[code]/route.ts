import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { handleGrantTokens, handleSetTokenContractMode } from '@/lib/tokens/tokenAdminActions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED_UPDATE_FIELDS = new Set(['company_name', 'maxStaff', 'planType', 'status', 'subscriptionStatus', 'branch_isolation']);
const ALLOWED_SUB_STATUS = ['ACTIVE', 'TRIAL', 'EXPIRED', 'CANCELED', 'FREE', 'PENDING_CANCEL'] as const;

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  let adminSession;
  try {
    adminSession = await verifyAdmin(request);
  } catch (err: any) {
    const msg = err.message || 'AUTH_FAILED';
    const status = msg.includes('AUTH_FORBIDDEN') ? 403 : msg.includes('AUTH') ? 401 : 500;
    return createErrorResponse(msg, status);
  }

  const { code } = await params;
  if (!code || typeof code !== 'string') {
    return createErrorResponse('INVALID_REQUEST: Company code is required.', 400);
  }

  try {
    const body = await request.json().catch(() => ({}));
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return createErrorResponse('INVALID_REQUEST: Body must be an object.', 400);
    }

    const { action } = body;
    if (!action || typeof action !== 'string') {
      return createErrorResponse('INVALID_REQUEST: action is required.', 400);
    }

    const companyRef = adminDb.collection('Companies').doc(code);
    const companyDoc = await companyRef.get();
    if (!companyDoc.exists) {
      return createErrorResponse('NOT_FOUND: Company does not exist.', 404);
    }

    if (action === 'UPDATE') {
      const updates = body.updates && typeof body.updates === 'object' ? { ...body.updates } : { ...body };
      delete updates.action;

      const keys = Object.keys(updates);
      if (keys.length === 0) {
        return createErrorResponse('INVALID_REQUEST: No fields to update.', 400);
      }

      for (const k of keys) {
        if (!ALLOWED_UPDATE_FIELDS.has(k)) {
          return createErrorResponse(`INVALID_REQUEST: Field '${k}' is not allowed in UPDATE.`, 400);
        }
      }

      if ('company_name' in updates) {
        if (typeof updates.company_name !== 'string' || updates.company_name.trim().length === 0 || updates.company_name.trim().length > 100) {
          return createErrorResponse('INVALID_REQUEST: company_name must be 1-100 characters.', 400);
        }
        updates.company_name = updates.company_name.trim();
      }

      if ('maxStaff' in updates) {
        if (typeof updates.maxStaff !== 'number' || !Number.isInteger(updates.maxStaff) || updates.maxStaff < 1) {
          return createErrorResponse('INVALID_REQUEST: maxStaff must be an integer >= 1.', 400);
        }
      }

      if ('subscriptionStatus' in updates) {
        const val = String(updates.subscriptionStatus).toUpperCase();
        if (!ALLOWED_SUB_STATUS.includes(val as any)) {
          return createErrorResponse('INVALID_REQUEST: Invalid subscriptionStatus value.', 400);
        }
        updates.subscriptionStatus = val;
      }

      if ('branch_isolation' in updates) {
        if (typeof updates.branch_isolation !== 'boolean') {
          return createErrorResponse('INVALID_REQUEST: branch_isolation must be a boolean.', 400);
        }
        if (updates.branch_isolation === true) {
          return createErrorResponse('branch_isolation 은 관리자앱에서 켤 수 없습니다. 고객사 대표가 코빌원 설정에서 점검 후 켭니다.', 400);
        }
      }

      await companyRef.update(updates);
      await logAuditEvent('UPDATE_COMPANY', adminSession, { companyCode: code, updates });
      return NextResponse.json({ success: true, updated: updates });
    }

    if (action === 'RENAME') {
      const rawName = body.company_name ?? body.newName;
      if (!rawName || typeof rawName !== 'string' || rawName.trim().length === 0 || rawName.trim().length > 100) {
        return createErrorResponse('INVALID_REQUEST: company_name must be 1-100 characters.', 400);
      }
      const trimmed = rawName.trim();

      const usersSnap = await adminDb.collection('Users').where('company_code', '==', code).get();
      const allOps: Array<{ ref: FirebaseFirestore.DocumentReference; data: Record<string, any> }> = [
        { ref: companyRef, data: { company_name: trimmed } },
        ...usersSnap.docs.map((docSnap) => ({ ref: docSnap.ref, data: { company_name: trimmed } })),
      ];

      for (let i = 0; i < allOps.length; i += 500) {
        const batch = adminDb.batch();
        allOps.slice(i, i + 500).forEach((op) => batch.update(op.ref, op.data));
        await batch.commit();
      }

      await logAuditEvent('RENAME_COMPANY', adminSession, {
        companyCode: code,
        oldName: companyDoc.data()?.company_name,
        newName: trimmed,
        affectedUsers: usersSnap.size,
      });

      return NextResponse.json({ success: true, company_name: trimmed, affectedUsers: usersSnap.size });
    }

    if (action === 'GRANT_TOKENS') {
      return await handleGrantTokens(adminSession, code, body);
    }

    if (action === 'SET_TOKEN_CONTRACT_MODE') {
      return await handleSetTokenContractMode(adminSession, code, body);
    }

    return createErrorResponse(`INVALID_REQUEST: Unknown action '${action}'.`, 400);
  } catch (error: any) {
    if (error.message && error.message.startsWith('NOT_FOUND:')) {
      return createErrorResponse(error.message, 404);
    }
    console.error('Error in companies/[code] PATCH:', error);
    return createErrorResponse(error.message || 'Internal server error', 500);
  }
}
