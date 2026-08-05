import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { calculateVatSummary, encryptSecret, VatApiConfig, VatTransactionItem } from '@/lib/finance/vatParser';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const companyCode = searchParams.get('company_code');
    if (!companyCode) {
      return NextResponse.json({ error: 'Company code is required' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const configDoc = await adminDb.doc(`Companies/${companyCode}/Settings/VatApiConfig`).get();
    const apiConfig: VatApiConfig = configDoc.exists ? (configDoc.data() as VatApiConfig) : { enabled: false, provider: 'POPBILL' };

    const itemsSnap = await adminDb.collection(`Companies/${companyCode}/VatTransactions`).limit(200).get();
    const items: VatTransactionItem[] = itemsSnap.docs.map(d => ({ id: d.id, ...d.data() } as VatTransactionItem));

    const summary = calculateVatSummary(items);

    return NextResponse.json({
      success: true,
      apiConfig: {
        enabled: apiConfig.enabled,
        provider: apiConfig.provider,
        hasApiKey: !!apiConfig.apiKey,
      },
      summary,
      itemsCount: items.length,
      items,
    });
  } catch (error: any) {
    return NextResponse.json({ error: 'Failed to fetch VAT data: ' + error.message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { company_code, action, apiConfig, items } = body;

    if (!company_code) {
      return NextResponse.json({ error: 'Company code is required' }, { status: 400 });
    }

    const adminDb = getAdminDb();

    // 1. API 설정 갱신 (암호화 적용)
    if (action === 'UPDATE_CONFIG' && apiConfig) {
      const encryptedSecret = apiConfig.apiSecret ? encryptSecret(apiConfig.apiSecret) : undefined;
      await adminDb.doc(`Companies/${company_code}/Settings/VatApiConfig`).set({
        enabled: !!apiConfig.enabled,
        provider: apiConfig.provider || 'POPBILL',
        apiKey: apiConfig.apiKey || '',
        ...(encryptedSecret ? { apiSecretEncrypted: encryptedSecret } : {}),
        updated_at: new Date().toISOString(),
      }, { merge: true });

      return NextResponse.json({ success: true, message: 'VAT API configuration updated securely.' });
    }

    // 2. 수동/자동 파싱 거래 항목 일괄 추가
    if (action === 'SAVE_ITEMS' && Array.isArray(items)) {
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
    return NextResponse.json({ error: 'VAT API execution failed: ' + error.message }, { status: 500 });
  }
}
