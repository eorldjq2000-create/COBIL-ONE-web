import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { apiError } from '@/lib/apiErrorResponse';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions';
import { checkRateLimit } from '@/lib/rateLimit';
import { buildHometaxProvider } from '@/lib/finance/taxInvoice/hometaxProviderFactory.server';
import { collectHometaxPeriod } from '@/services/finance/vat/hometaxService';
import { requireCorpNum } from '@/lib/finance/requireCorpNum';

export const dynamic = 'force-dynamic';

const collectBodySchema = z
  .object({
    kind: z.enum(['SALES', 'PURCHASE']),
    quarter: z.string().regex(/^\d{4}[-_]?Q[1-4]$/i, 'quarter must be YYYYQ[1-4]'),
  })
  .strict();

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.status !== 200 || !auth.uid || !auth.userData?.company_code) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status !== 200 ? auth.status : 401 });
    }

    const { uid, userData } = auth;
    const cc = userData.company_code;
    const db = getAdminDb();
    const isMasterOrAdmin = userData.role === 'master' || userData.role === 'admin';
    const canWrite = isMasterOrAdmin || (await checkWritePermission(uid, cc, 'canWriteFinance', db));
    if (!canWrite) {
      return NextResponse.json({ error: '재무 작성 권한이 없습니다.', code: 'FORBIDDEN' }, { status: 403 });
    }

    const rl = await checkRateLimit(`vat-collect:${cc}`, 20, 60);
    if (!rl.success) {
      return NextResponse.json({ error: '요청이 너무 많습니다. 잠시 후 다시 시도하세요.', code: 'RATE_LIMITED' }, { status: 429 });
    }

    const compSnap = await db.doc(`Companies/${cc}`).get();
    const compData = compSnap.exists ? compSnap.data() : null;
    const isAddonActive = compData?.activeModules?.addon_hometax?.status === 'ACTIVE';
    if (!isAddonActive) {
      return NextResponse.json({
        error: '홈택스 부가세 자동 연동 옵션 구독이 필요합니다.',
        code: 'ADDON_REQUIRED',
      }, { status: 403 });
    }

    const rawBody = await req.json().catch(() => null);
    const parsed = collectBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ error: '입력 데이터 검증 실패', details: parsed.error.issues }, { status: 400 });
    }
    const { kind, quarter } = parsed.data;

    const providerRes = await buildHometaxProvider({ db, env: process.env });
    if (!providerRes.ok) {
      return NextResponse.json({
        error: '홈택스 연동 API 키가 설정되지 않았습니다.',
        code: 'PROVIDER_NOT_CONFIGURED',
      }, { status: 409 });
    }
    const provider = providerRes.provider;

    const corpNum = requireCorpNum(compData);
    if (!corpNum) {
      return NextResponse.json({ error: '유효한 사업자등록번호가 필요합니다.', code: 'BIZ_NO_REQUIRED' }, { status: 400 });
    }

    const certRes = await provider.checkCertificate(corpNum);
    if (certRes.ok && certRes.registered === false) {
      const popupRes = await provider.getCertificatePopUpURL(corpNum);
      const url = popupRes.ok ? popupRes.url : undefined;
      return NextResponse.json({
        error: '팝빌에 홈택스 인증서 등록이 필요합니다.',
        code: 'HOMETAX_CERT_REQUIRED',
        url,
      }, { status: 409 });
    }

    const collectResult = await collectHometaxPeriod({
      db,
      company_code: cc,
      corpNum,
      kind,
      quarter: quarter.toUpperCase(),
      provider,
    });

    if (!collectResult.ok) {
      return NextResponse.json(collectResult, { status: 500 });
    }

    return NextResponse.json({ success: true, ...collectResult });
  } catch (caught: unknown) {
    return apiError(caught);
  }
}
