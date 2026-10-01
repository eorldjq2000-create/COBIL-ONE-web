import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';
import { apiError } from '@/lib/apiErrorResponse';
import { recommendBestVendor } from '@/lib/scm/priceMasterEngine';
import { VendorItemPriceContract } from '@/types/priceMaster';
import { verifyTokenWithMfa } from '@/lib/api-auth';
import { checkCompanyModules } from '@/lib/subscription/apiModuleGate';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyTokenWithMfa(req);
    if ('error' in authResult) return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    const { uid, decoded, userData } = authResult;
    const company_code = userData?.company_code;
    if (!company_code) return NextResponse.json({ error: 'No company' }, { status: 400 });

    const isSubscribed = await checkCompanyModules(company_code, ['sales', 'scm'], userData?.role);
    if (!isSubscribed) return NextResponse.json({ error: 'MODULE_NOT_SUBSCRIBED' }, { status: 403 });

    const { searchParams } = new URL(req.url);
    const itemId = searchParams.get('item_id');
    const orderQty = Number(searchParams.get('quantity') || 100);

    const contractsRef = adminDb.collection('Companies').doc(company_code).collection('PriceContracts');
    let query: FirebaseFirestore.Query = contractsRef;
    if (itemId) {
      query = query.where('item_id', '==', itemId);
    }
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
    const { uid, decoded, userData } = authResult;
    const company_code = userData?.company_code;
    if (!company_code) return NextResponse.json({ error: 'No company' }, { status: 400 });

    const isSubscribed = await checkCompanyModules(company_code, ['sales', 'scm'], userData?.role);
    if (!isSubscribed) return NextResponse.json({ error: 'MODULE_NOT_SUBSCRIBED' }, { status: 403 });

    const body = await req.json();
    const { item_id, item_name, vendor_id, vendor_name, contract_unit_price, moq = 1, lead_time_days = 3, valid_from, valid_to, currency = 'KRW' } = body;

    if (!item_id || !vendor_id || !contract_unit_price) {
      return NextResponse.json({ error: '필수 계약 정보가 누락되었습니다.' }, { status: 400 });
    }

    const contractsRef = adminDb.collection('Companies').doc(company_code).collection('PriceContracts');
    const newDoc = contractsRef.doc();
    const newContract: VendorItemPriceContract = {
      item_id,
      item_name: item_name || '품목',
      vendor_id,
      vendor_name: vendor_name || '공급사',
      contract_unit_price: Number(contract_unit_price),
      currency,
      moq: Number(moq || 1),
      lead_time_days: Number(lead_time_days || 3),
      valid_from: valid_from || new Date().toISOString().slice(0, 10),
      valid_to: valid_to || '2099-12-31',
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
