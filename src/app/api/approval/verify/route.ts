import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { canViewHrServer } from '@/utils/permissions/serverPermissions';
import { canSeeApproval, Viewer } from '@/services/approval/approvalDocVisibility';
import { computeApprovalContentHash } from '@/services/approval/approvalContentHash';
import { apiError } from '@/lib/apiErrorResponse';

export async function GET(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const uid = authResult.uid;
    const company_code = authResult.userData.company_code;

    if (!company_code || !uid) {
      return NextResponse.json({ error: '권한 정보가 누락되었습니다.' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const collectionName = searchParams.get('collectionName') || 'Approvals';
    const approvalId = searchParams.get('approvalId');

    if (!approvalId) {
      return NextResponse.json({ error: '결재 문서 ID가 없습니다.' }, { status: 400 });
    }

    const allowed = ['Approvals', 'LeaveRequests', 'Workflow_Docs'];
    if (!allowed.includes(collectionName)) {
      return NextResponse.json({ error: '허용되지 않은 결재 대상 컬렉션입니다.' }, { status: 400 });
    }

    const db = getAdminDb();
    const docRef = db.collection('Companies').doc(company_code).collection(collectionName).doc(approvalId);
    const docSnap = await docRef.get();

    if (!docSnap.exists) {
      return NextResponse.json({ error: '결재 문서를 찾을 수 없습니다.' }, { status: 404 });
    }

    const docData = docSnap.data()!;
    const branchVal = authResult.userData.branch || authResult.userData.branch_id;
    const viewer: Viewer = {
      uid,
      role: typeof authResult.userData.role === 'string' ? authResult.userData.role : undefined,
      rank: typeof authResult.userData.rank === 'string' ? authResult.userData.rank : undefined,
      branch_id: typeof branchVal === 'string' ? branchVal : null,
      canViewHR: Boolean(canViewHrServer(authResult.userData)),
    };

    if (!canSeeApproval(viewer, docData)) {
      return NextResponse.json({ error: '결재 문서 열람 권한이 없습니다.' }, { status: 403 });
    }

    const computed = computeApprovalContentHash(docData);
    const stored = docData.content_hash || null;
    const match = Boolean(stored && stored === computed);

    return NextResponse.json({
      hashed: computed,
      has_hash: Boolean(stored),
      match,
      hashed_at: docData.hashed_at || null,
    });
  } catch (error: any) {
    return apiError(error, '검증 처리 중 오류가 발생했습니다.');
  }
}
