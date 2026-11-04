import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import { calculateVatSummary, encryptSecret, VatTransactionItem } from '@/lib/finance/vatParser';
import {
  buildVatDocId,
  getQuarterFromDate,
  saveVatItemsBodySchema,
} from '@/lib/finance/vat/vatItemSchema';
import { normalizeVatProvider } from '@/lib/finance/vat/vatProviderNormalize';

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
      provider: normalizeVatProvider(apiConfigData?.provider),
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
    const { action, apiConfig } = body || {};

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
        provider: normalizeVatProvider(apiConfig.provider),
        ...(keyToSave ? { apiKey: keyToSave } : {}),
        ...(encryptedSecret ? { apiSecretEncrypted: encryptedSecret } : {}),
        updated_at: new Date().toISOString(),
      }, { merge: true });

      return NextResponse.json({ success: true, message: 'VAT API configuration updated securely.' });
    }

    // 2. 수동/자동 파싱 거래 항목 일괄 추가 (HTAX-0: zod 검증 + 결정적 id 중복 방지)
    if (action === 'SAVE_ITEMS') {
      const canWrite = await checkWritePermission(uid, company_code, 'canWriteFinance', adminDb);
      if (!canWrite) {
        return NextResponse.json({ error: '재무/회계 데이터 작성 권한이 없습니다.' }, { status: 403 });
      }

      const parseResult = saveVatItemsBodySchema.safeParse(body);
      if (!parseResult.success) {
        return NextResponse.json(
          { error: '입력 데이터 검증 실패', details: parseResult.error.issues },
          { status: 400 }
        );
      }

      const validatedItems = parseResult.data.items;
      const fingerprintMap = new Map<string, number>();
      const seenDocIds = new Set<string>();
      let inserted = 0;
      let duplicates = 0;
      const itemsToCreate: Array<{ docId: string; docData: Record<string, any> }> = [];

      for (const item of validatedItems) {
        const docId = buildVatDocId(item, fingerprintMap);
        if (seenDocIds.has(docId)) {
          duplicates++;
          continue;
        }
        seenDocIds.add(docId);

        const docData: Record<string, any> = {
          kind: item.kind,
          doc_type: item.doc_type,
          issue_date: item.issue_date,
          counterparty_name: item.counterparty_name,
          supply: item.supply,
          vat: item.vat,
          source: item.source,
          period: getQuarterFromDate(item.issue_date),
          created_at: new Date().toISOString(),
          type: item.kind,
          taxType: 'TAXABLE',
          supplyAmount: item.supply,
          vatAmount: item.vat,
          totalAmount: item.supply + item.vat,
          businessName: item.counterparty_name,
          businessNumber: item.counterparty_biz_no || '',
          date: item.issue_date,
        };
        if (item.approval_no !== undefined) docData.approval_no = item.approval_no;
        if (item.counterparty_biz_no !== undefined) docData.counterparty_biz_no = item.counterparty_biz_no;

        itemsToCreate.push({ docId, docData });
      }

      const CHUNK_SIZE = 50;
      for (let i = 0; i < itemsToCreate.length; i += CHUNK_SIZE) {
        const chunk = itemsToCreate.slice(i, i + CHUNK_SIZE);
        await Promise.all(
          chunk.map(async ({ docId, docData }) => {
            const ref = adminDb.collection(`Companies/${company_code}/VatTransactions`).doc(docId);
            try {
              await ref.create(docData);
              inserted++;
            } catch (dupErr: any) {
              const isDup = dupErr?.code === 6 || dupErr?.code === 'ALREADY_EXISTS' ||
                /already exists/i.test(String(dupErr));
              if (isDup) duplicates++;
              else throw dupErr;
            }
          })
        );
      }

      return NextResponse.json({ success: true, inserted, duplicates, count: inserted });
    }

    return NextResponse.json({ error: 'Invalid action parameter' }, { status: 400 });
  } catch (error: any) {
    return apiError(error);
  }
}
