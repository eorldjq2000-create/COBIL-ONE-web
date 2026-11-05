import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import { buildHometaxProvider } from '@/lib/finance/taxInvoice/hometaxProviderFactory.server';
import { fetchAndSaveJobResults } from '@/services/finance/vat/hometaxService';
import { requireCorpNum } from '@/lib/finance/requireCorpNum';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ jobId: string }> }
) {
  try {
    const auth = await verifyUser(req);
    if (auth.status !== 200 || !auth.uid || !auth.userData?.company_code) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status !== 200 ? auth.status : 401 });
    }

    const { uid, userData } = auth;
    const cc = userData.company_code;
    const db = getAdminDb();
    const isMasterOrAdmin = userData.role === 'master' || userData.role === 'admin';
    const canView = isMasterOrAdmin || (await checkViewPermission(uid, cc, 'canViewFinance', db, userData));
    if (!canView) {
      return NextResponse.json({ error: '재무 조회 권한이 없습니다.', code: 'FORBIDDEN' }, { status: 403 });
    }

    const { jobId } = await context.params;
    if (!jobId) {
      return NextResponse.json({ error: 'jobId is required' }, { status: 400 });
    }

    const jobRef = db.collection(`Companies/${cc}/HometaxJobs`).doc(jobId);
    const jobSnap = await jobRef.get();
    if (!jobSnap.exists) {
      return NextResponse.json({ error: '작업을 찾을 수 없습니다.', code: 'NOT_FOUND' }, { status: 404 });
    }

    let jobData = jobSnap.data() || {};
    if (jobData.status === 'RUNNING' || jobData.status === 'WAITING') {
      const providerRes = await buildHometaxProvider({ db, env: process.env });
      if (providerRes.ok) {
        const compSnap = await db.doc(`Companies/${cc}`).get();
        const compData = compSnap.exists ? compSnap.data() : null;
        const corpNum = requireCorpNum(compData);
        if (!corpNum) {
          return NextResponse.json({ error: '유효한 사업자등록번호가 필요합니다.', code: 'BIZ_NO_REQUIRED' }, { status: 400 });
        }

        const stateRes = await providerRes.provider.getJobState(corpNum, jobId);
        if (stateRes.ok && stateRes.status === 'COMPLETED') {
          const saved = await fetchAndSaveJobResults(
            db,
            cc,
            corpNum,
            jobData.quarter || '2026Q4',
            jobId,
            providerRes.provider
          );
          jobData = { ...jobData, status: 'COMPLETED', ...saved };
        } else if (stateRes.ok && stateRes.status === 'FAILED') {
          await jobRef.set({ status: 'FAILED', errorReason: stateRes.errorReason || '실패' }, { merge: true });
          jobData = { ...jobData, status: 'FAILED', errorReason: stateRes.errorReason };
        }
      }
    }

    return NextResponse.json({ success: true, job: jobData });
  } catch (caught: unknown) {
    return apiError(caught);
  }
}
