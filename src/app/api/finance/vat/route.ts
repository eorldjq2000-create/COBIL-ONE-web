import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import { calculateVatSummary, encryptSecret, VatApiConfig, VatTransactionItem } from '@/lib/finance/vatParser';

export async function GET(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const uid = authResult.uid;
    if (!uid) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const company_code = authResult.userData.company_code;
    const role = authResult.userData.role;
    const adminDb = getAdminDb();

    if (role !== 'master' && role !== 'admin') {
      const allowed = await checkViewPermission(uid, company_code, 'canViewFinance', adminDb, authResult.userData);
      if (!allowed) {
        return NextResponse.json({ error: '재무 조회 권한이 없습니다.', code: 'FORBIDDEN' }, { status: 403 });
      }
    }

    const configDoc = await adminDb.doc(`Companies/${company_code}/Settings/VatApiConfig`).get();
    const apiConfigData = configDoc.exists ? configDoc.data() : null;
    const rawApiKey = typeof apiConfigData?.apiKey === 'string' ? apiConfigData.apiKey.trim() : '';
    const apiConfig = {
      enabled: apiConfigData?.enabled ?? false,
      provider: apiConfigData?.provider || 'POPBILL',
      hasApiKey: rawApiKey.length > 0,
      hasApiSecret: !!apiConfigData?.apiSecretEncrypted,
    };

    const itemsSnap = await adminDb.collection(`Companies/${company_code}/VatTransactions`).limit(200).get();
    const items: VatTransactionItem[] = itemsSnap.docs.map(d => ({ id: d.id, ...d.data() } as VatTransactionItem));

    const summary = calculateVatSummary(items);

    return NextResponse.json({
      success: true,
      apiConfig,
      summary,
      itemsCount: items.length,
      items,
    });
  } catch (error: any) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const company_code = authResult.userData.company_code;
    const uid = authResult.uid;
    const adminDb = getAdminDb();

    const body = await request.json();
    const { action, apiConfig, items } = body;

    // 1. API 설정 갱신 (암호화 적용) - 관리자/쓰기 권한 필요
    if (action === 'UPDATE_CONFIG' && apiConfig) {
      const canWrite = await checkWritePermission(uid, company_code, 'canWriteFinance', adminDb);
      if (!canWrite) {
        return NextResponse.json({ error: '재무/회계 설정 변경 권한이 없습니다.' }, { status: 403 });
      }

      const encryptedSecret = apiConfig.apiSecret ? encryptSecret(apiConfig.apiSecret) : undefined;
      const keyToSave = typeof apiConfig.apiKey === 'string' && apiConfig.apiKey.trim().length > 0
        ? apiConfig.apiKey.trim()
        : undefined;
      await adminDb.doc(`Companies/${company_code}/Settings/VatApiConfig`).set({
        enabled: !!apiConfig.enabled,
        provider: apiConfig.provider || 'POPBILL',
        ...(keyToSave ? { apiKey: keyToSave } : {}),
        ...(encryptedSecret ? { apiSecretEncrypted: encryptedSecret } : {}),
        updated_at: new Date().toISOString(),
      }, { merge: true });

      return NextResponse.json({ success: true, message: 'VAT API configuration updated securely.' });
    }

    // 2. 수동/자동 파싱 거래 항목 일괄 추가
    if (action === 'SAVE_ITEMS' && Array.isArray(items)) {
      const canWrite = await checkWritePermission(uid, company_code, 'canWriteFinance', adminDb);
      if (!canWrite) {
        return NextResponse.json({ error: '재무/회계 데이터 작성 권한이 없습니다.' }, { status: 403 });
      }

      const batch = adminDb.batch();
      for (const item of items) {
        const ref = adminDb.collection(`Companies/${company_code}/VatTransactions`).doc();
        batch.set(ref, {
          ...item,
          created_at: new Date().toISOString(),
          source: item.source || 'MANUAL_EXCEL',
        });
      }
      await batch.commit();
      return NextResponse.json({ success: true, count: items.length });
    }

    return NextResponse.json({ error: 'Invalid action parameter' }, { status: 400 });
  } catch (error: any) {
    return apiError(error);
  }
}
