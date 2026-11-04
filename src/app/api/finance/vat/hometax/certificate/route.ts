import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import { buildHometaxProvider } from '@/lib/finance/taxInvoice/hometaxProviderFactory.server';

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
    const corpNumRaw = compData?.biz_no || compData?.businessNumber || compData?.corp_num || '1234567890';
    const corpNum = String(corpNumRaw).replace(/\D/g, '').slice(0, 10) || '1234567890';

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
