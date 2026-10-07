import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { canViewHrServer } from '@/utils/permissions/serverPermissions';
import {
  canSeeApproval,
  canSeeLeave,
  type Viewer,
  type ApprovalDocLike,
} from '@/services/approval/approvalDocVisibility';

const ALLOWED_COLLECTIONS = new Set(['Approvals', 'LeaveRequests', 'Workflow_Docs']);

function serializeDatesToIso(val: unknown): unknown {
  if (val === null || val === undefined) return val;
  if (typeof val === 'object') {
    if (val instanceof Date) {
      return val.toISOString();
    }
    const withToDate = val as { toDate?: () => Date; toMillis?: () => number };
    if (typeof withToDate.toDate === 'function') {
      try {
        return withToDate.toDate().toISOString();
      } catch {
        return null;
      }
    }
    if (typeof withToDate.toMillis === 'function') {
      try {
        return new Date(withToDate.toMillis()).toISOString();
      } catch {
        return null;
      }
    }
    if (Array.isArray(val)) {
      return val.map(serializeDatesToIso);
    }
    const record = val as Record<string, unknown>;
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(record)) {
      result[key] = serializeDatesToIso(value);
    }
    return result;
  }
  return val;
}

export async function GET(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json(
        { error: authResult.error || 'Unauthorized' },
        { status: authResult.status || 401 }
      );
    }

    const { uid, userData } = authResult;
    const company_code = userData.company_code;

    if (!company_code || !uid) {
      return NextResponse.json(
        { error: '권한 정보가 누락되었습니다.' },
        { status: 403 }
      );
    }

    const isMasterOrAdmin = userData.role === 'master' || userData.role === 'admin';
    if (userData.is_approved === false && !isMasterOrAdmin) {
      return NextResponse.json(
        { error: '승인 대기 중인 계정입니다.' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id') || searchParams.get('approvalId');
    const collectionName =
      searchParams.get('collection') ||
      searchParams.get('collectionName') ||
      'Approvals';

    if (!id || !ALLOWED_COLLECTIONS.has(collectionName)) {
      return NextResponse.json(
        { error: '결재 문서를 찾을 수 없습니다.' },
        { status: 404 }
      );
    }

    const db = getAdminDb();
    const docRef = db
      .collection('Companies')
      .doc(company_code)
      .collection(collectionName)
      .doc(id);
    const docSnap = await docRef.get();

    if (!docSnap.exists) {
      return NextResponse.json(
        { error: '결재 문서를 찾을 수 없습니다.' },
        { status: 404 }
      );
    }

    const rawData = docSnap.data() as ApprovalDocLike;
    const branchVal = userData.branch || userData.branch_id;
    const viewer: Viewer = {
      uid,
      role: typeof userData.role === 'string' ? userData.role : undefined,
      rank: typeof userData.rank === 'string' ? userData.rank : undefined,
      branch_id: typeof branchVal === 'string' ? branchVal : null,
      canViewHR: Boolean(canViewHrServer(userData)),
    };

    const isVisible =
      collectionName === 'LeaveRequests'
        ? canSeeLeave(viewer, rawData)
        : canSeeApproval(viewer, rawData);

    if (!isVisible) {
      return NextResponse.json(
        { error: '결재 문서를 찾을 수 없습니다.' },
        { status: 404 }
      );
    }

    const serialized = serializeDatesToIso(rawData) as Record<string, unknown>;
    const docResponse = {
      ...serialized,
      id: docSnap.id,
      _originalCollection: collectionName,
      collection: collectionName,
    };

    return NextResponse.json({
      success: true,
      doc: docResponse,
    });
  } catch (error: unknown) {
    return apiError(error, '결재 문서를 불러오지 못했습니다.');
  }
}
