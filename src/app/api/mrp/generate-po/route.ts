import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { db } from '@/lib/firebaseAdmin';
import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const company_code = authResult.userData.company_code;
    const uid = authResult.uid;
    const userBranch = authResult.userData.branch || '본사';

    const { materials } = await req.json();

    if (!materials || !Array.isArray(materials) || materials.length === 0) {
      return NextResponse.json({ error: '발주할 부족 자재 목록이 없습니다.' }, { status: 400 });
    }

    // 발주가 필요한 항목들만 필터링 (moqRoundedQty > 0)
    const neededMaterials = materials.filter((m: any) => (m.moqRoundedQty || m.netRequiredQty) > 0);
    if (neededMaterials.length === 0) {
      return NextResponse.json({ error: '부족한 수량이 있는 자재가 없습니다.' }, { status: 400 });
    }

    // 공급업체(Vendor)별로 그룹화
    const vendorGroups: Record<string, any[]> = {};
    neededMaterials.forEach((m: any) => {
      const vendorName = m.preferredVendorName || '일반 협력사';
      if (!vendorGroups[vendorName]) {
        vendorGroups[vendorName] = [];
      }
      vendorGroups[vendorName].push(m);
    });

    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const createdPoIds: string[] = [];

    const batch = db.batch();

    for (const [vendorName, items] of Object.entries(vendorGroups)) {
      const poRef = db.collection('Companies').doc(company_code).collection('PurchaseOrders').doc();
      const poNo = `PO-${dateStr}-${Math.floor(1000 + Math.random() * 9000)}`;

      let totalAmount = 0;
      const mappedItems = items.map((it: any) => {
        const orderQty = it.moqRoundedQty || it.netRequiredQty;
        const unitPrice = it.unitPrice || 0;
        const itemTotal = orderQty * unitPrice;
        totalAmount += itemTotal;

        return {
          item_id: it.itemId,
          item_name: it.itemName,
          order_qty: orderQty,
          unit_price: unitPrice,
          total_price: itemTotal,
          suggested_order_date: it.suggestedOrderDate || '',
          lead_time_days: it.leadTimeDays || 0
        };
      });

      batch.set(poRef, {
        po_number: poNo,
        vendor_name: vendorName,
        branch_id: userBranch,
        status: 'SUBMITTED', // 상신 상태
        total_amount: totalAmount,
        items: mappedItems,
        memo: 'MRP II 자동 전개 기반 부족 자재 일괄 발주',
        created_by: uid,
        created_at: new Date(),
        updated_at: new Date()
      });

      createdPoIds.push(poNo);
    }

    await batch.commit();

    return NextResponse.json({
      success: true,
      createdPoCount: createdPoIds.length,
      poNumbers: createdPoIds
    });
  } catch (error: any) {
    return apiError(error);
  }
}
