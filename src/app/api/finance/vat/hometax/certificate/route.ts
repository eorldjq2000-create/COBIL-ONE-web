import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import { buildHometaxProvider } from '@/lib/finance/taxInvoice/hometaxProviderFactory.server';
import { requireCorpNum } from '@/lib/finance/requireCorpNum';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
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

    const providerRes = await buildHometaxProvider({ db, env: process.env });
    if (!providerRes.ok) {
      return NextResponse.json({
        success: true,
        configured: false,
        code: 'PROVIDER_NOT_CONFIGURED',
      });
    }

    const compSnap = await db.doc(`Companies/${cc}`).get();
    const compData = compSnap.exists ? compSnap.data() : null;
    const corpNum = requireCorpNum(compData);
    if (!corpNum) {
      return NextResponse.json({ error: '유효한 사업자등록번호가 필요합니다.', code: 'BIZ_NO_REQUIRED' }, { status: 400 });
    }

    const provider = providerRes.provider;
    const certRes = await provider.checkCertificate(corpNum);
    const popupRes = await provider.getCertificatePopUpURL(corpNum);

    const registered = certRes.ok ? certRes.registered : false;
    const expiration = certRes.ok && 'expiration' in certRes ? certRes.expiration : undefined;
    const popupUrl = popupRes.ok ? popupRes.url : undefined;

    return NextResponse.json({
      success: true,
      configured: true,
      registered,
      expiration,
      popupUrl,
    });
  } catch (caught: unknown) {
    return apiError(caught);
  }
}
