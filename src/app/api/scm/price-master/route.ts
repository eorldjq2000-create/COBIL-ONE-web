import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';
import { apiError } from '@/lib/apiErrorResponse';
import { recommendBestVendor } from '@/lib/scm/priceMasterEngine';
import { VendorItemPriceContract } from '@/types/priceMaster';
import { verifyTokenWithMfa } from '@/lib/api-auth';
import { checkCompanyModules } from '@/lib/subscription/apiModuleGate';
import { checkWritePermission } from '@/utils/permissions';
import { toKstDateString } from '@/lib/kst';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyTokenWithMfa(req);
    if ('error' in authResult) return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    const { userData } = authResult;
    const company_code = userData?.company_code;
    if (!company_code) return NextResponse.json({ error: 'No company' }, { status: 400 });

    const isSubscribed = await checkCompanyModules(company_code, ['sales', 'scm'], userData?.role);
    if (!isSubscribed) return NextResponse.json({ error: 'MODULE_NOT_SUBSCRIBED' }, { status: 403 });

    const { searchParams } = new URL(req.url);
    const itemId = searchParams.get('item_id');

    let orderQty = 100;
    if (searchParams.has('quantity')) {
      const rawQty = searchParams.get('quantity');
      const parsed = Number(rawQty);
      if (!Number.isInteger(parsed) || parsed <= 0) {
        return NextResponse.json({ error: 'quantity must be a positive integer' }, { status: 400 });
      }
      orderQty = parsed;
    }

    const contractsRef = adminDb.collection('Companies').doc(company_code).collection('PriceContracts');
    let query: FirebaseFirestore.Query = contractsRef;
    if (itemId) {
      query = query.where('item_id', '==', itemId);
    }
    query = query.limit(200);
    const snap = await query.get();

    const contracts: VendorItemPriceContract[] = snap.docs.map(doc => ({
      id: doc.id,
      ...(doc.data() as any),
    }));

    const recommendation = recommendBestVendor(contracts, orderQty);

    return NextResponse.json({
      success: true,
      item_id: itemId,
      order_quantity: orderQty,
      recommendation,
      contracts,
    });
  } catch (err: any) {
    return apiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyTokenWithMfa(req);
    if ('error' in authResult) return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    const { uid, userData } = authResult;
    const company_code = userData?.company_code;
    if (!company_code) return NextResponse.json({ error: 'No company' }, { status: 400 });

    const isSubscribed = await checkCompanyModules(company_code, ['sales', 'scm'], userData?.role);
    if (!isSubscribed) return NextResponse.json({ error: 'MODULE_NOT_SUBSCRIBED' }, { status: 403 });

    const userRole = userData?.role;
    const hasPerm = userRole === 'master' || userRole === 'admin' || await checkWritePermission(uid, company_code, 'canManageWarehouse', adminDb);
    if (!hasPerm) {
      return NextResponse.json({ error: '단가 계약 등록 권한이 없습니다. (권한: canManageWarehouse)' }, { status: 403 });
    }

    const body = await req.json();
    const { item_id, item_name, vendor_id, contract_unit_price, moq, lead_time_days, valid_from, valid_to, currency } = body;

    if (typeof item_id !== 'string' || !item_id.trim() || typeof vendor_id !== 'string' || !vendor_id.trim()) {
      return NextResponse.json({ error: '필수 계약 정보가 누락되었습니다.' }, { status: 400 });
    }

    if (typeof contract_unit_price !== 'number' || !Number.isFinite(contract_unit_price) || contract_unit_price <= 0) {
      return NextResponse.json({ error: '계약 단가는 0보다 큰 유한수여야 합니다.' }, { status: 400 });
    }

    let parsedMoq = 1;
    if (moq !== undefined && moq !== null) {
      if (typeof moq !== 'number' || !Number.isInteger(moq) || moq <= 0) {
        return NextResponse.json({ error: 'MOQ는 양의 정수여야 합니다.' }, { status: 400 });
      }
      parsedMoq = moq;
    }

    let parsedLeadTime = 3;
    if (lead_time_days !== undefined && lead_time_days !== null) {
      if (typeof lead_time_days !== 'number' || !Number.isInteger(lead_time_days) || lead_time_days < 0 || lead_time_days > 365) {
        return NextResponse.json({ error: '리드타임은 0 이상 365 이하의 정수여야 합니다.' }, { status: 400 });
      }
      parsedLeadTime = lead_time_days;
    }

    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (valid_from !== undefined && valid_from !== null && valid_from !== '') {
      if (typeof valid_from !== 'string' || !dateRegex.test(valid_from)) {
        return NextResponse.json({ error: '시작일은 YYYY-MM-DD 형식이어야 합니다.' }, { status: 400 });
      }
    }

    if (valid_to !== undefined && valid_to !== null && valid_to !== '') {
      if (typeof valid_to !== 'string' || !dateRegex.test(valid_to)) {
        return NextResponse.json({ error: '종료일은 YYYY-MM-DD 형식이어야 합니다.' }, { status: 400 });
      }
    }

    if (valid_from && valid_to && valid_to < valid_from) {
      return NextResponse.json({ error: '종료일은 시작일 이후여야 합니다.' }, { status: 400 });
    }

    const ALLOWED_CURRENCIES = ['KRW', 'USD', 'JPY', 'CNY', 'EUR'] as const;
    const targetCurrency = currency || 'KRW';
    if (!ALLOWED_CURRENCIES.includes(targetCurrency as any)) {
      return NextResponse.json({ error: '지원하지 않는 통화입니다.' }, { status: 400 });
    }

    const clientDoc = await adminDb.collection('Companies').doc(company_code).collection('Clients').doc(vendor_id).get();
    if (!clientDoc.exists || clientDoc.data()?.is_deleted) {
      return NextResponse.json({ error: '거래처를 찾을 수 없습니다.' }, { status: 400 });
    }

    const clientData = clientDoc.data() || {};
    const resolvedVendorName = clientData.name ?? clientData.client_name ?? '';
    const resolvedItemName = (typeof item_name === 'string' && item_name.trim().length > 0) ? item_name.trim() : item_id;
    const resolvedValidFrom = (valid_from && String(valid_from).trim()) ? String(valid_from).trim() : toKstDateString();
    const resolvedValidTo = (valid_to && String(valid_to).trim()) ? String(valid_to).trim() : null;

    const contractsRef = adminDb.collection('Companies').doc(company_code).collection('PriceContracts');
    const newDoc = contractsRef.doc();
    const newContract: VendorItemPriceContract = {
      item_id,
      item_name: resolvedItemName,
      vendor_id,
      vendor_name: resolvedVendorName,
      contract_unit_price,
      currency: targetCurrency,
      moq: parsedMoq,
      lead_time_days: parsedLeadTime,
      valid_from: resolvedValidFrom,
      valid_to: resolvedValidTo as any,
      is_active: true,
    };

    await newDoc.set({
      ...newContract,
      created_by: uid,
      created_at: new Date().toISOString(),
    });

    return NextResponse.json({ success: true, contract_id: newDoc.id, contract: newContract });
  } catch (err: any) {
    return apiError(err);
  }
}
