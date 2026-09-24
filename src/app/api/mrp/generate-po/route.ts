import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { db } from '@/lib/firebaseAdmin';
import { checkWritePermission } from '@/utils/permissions';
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

    if (!company_code) {
      return NextResponse.json({ error: '소속 회사 정보가 누락되었습니다.' }, { status: 403 });
    }

    const canWrite = await checkWritePermission(uid, company_code, 'canWriteProduction', db);
    if (!canWrite) {
      return NextResponse.json({ error: '발주 권한이 없습니다. (권한: canWriteProduction)' }, { status: 403 });
    }

    const idempotencyKey = req.headers.get("Idempotency-Key");
    if (!idempotencyKey) {
      return NextResponse.json({ error: 'Idempotency-Key header is required' }, { status: 400 });
    }

    const companyRef = db.collection('Companies').doc(company_code);
    const idempotencyRef = companyRef.collection('IdempotentKeys').doc(idempotencyKey);
    const idKeySnap = await idempotencyRef.get();
    if (idKeySnap.exists) {
      // 회사 단위 중복 무시: 기존 완료 내역 반환 (추가 쓰기 0회)
      const existingData = idKeySnap.data();
      return NextResponse.json({
        success: true,
        message: 'Already processed',
        createdPoCount: existingData?.createdPoCount || 0,
        poNumbers: existingData?.poNumbers || []
      }, { status: 200 });
    }

    const { materials } = await req.json();

    if (!materials || !Array.isArray(materials) || materials.length === 0) {
      return NextResponse.json({ error: '발주할 부족 자재 목록이 없습니다.' }, { status: 400 });
    }

    // 발주가 필요한 항목들만 필터링 (moqRoundedQty > 0 || netRequiredQty > 0)
    const neededMaterials = materials.filter((m: any) => {
      const rawQty = m.moqRoundedQty ?? m.netRequiredQty;
      return rawQty != null && rawQty > 0;
    });

    if (neededMaterials.length === 0) {
      return NextResponse.json({ error: '부족한 수량이 있는 자재가 없습니다.' }, { status: 400 });
    }

    // 수량 양의 정수 검증 및 거래처 검증
    for (const m of neededMaterials) {
      const orderQty = m.moqRoundedQty ?? m.netRequiredQty;
      if (typeof orderQty !== 'number' || !Number.isInteger(orderQty) || orderQty <= 0) {
        return NextResponse.json({ error: '발주 수량은 양의 정수여야 합니다.' }, { status: 400 });
      }

      const vendor = m.preferredVendorName || m.vendor_name || m.vendorName;
      if (!vendor || String(vendor).trim() === '' || String(vendor).trim() === '미지정') {
        return NextResponse.json({ error: `[${m.itemName || m.name || '자재'}] 거래처 정보가 누락되었습니다.` }, { status: 400 });
      }
    }

    // 서버가 품목 마스터 매입가 조회 (클라이언트 단가 무시)
    const itemIds = Array.from(new Set(neededMaterials.map((m: any) => m.itemId || m.item_id).filter(Boolean)));
    const masterItemPrices = new Map<string, number>();

    if (itemIds.length > 0) {
      const chunkSize = 10;
      for (let i = 0; i < itemIds.length; i += chunkSize) {
        const chunk = itemIds.slice(i, i + chunkSize);
        try {
          const mSnap = await companyRef.collection('Master_Items').where('__name__', 'in', chunk).get();
          mSnap.forEach((d: any) => {
            const data = d.data();
            const p = Number(data.purchase_price ?? data.cost_price ?? data.price ?? 0);
            masterItemPrices.set(d.id, p);
          });
        } catch {
          for (const id of chunk) {
            const d = await companyRef.collection('Master_Items').doc(id).get();
            if (d.exists) {
              const data = d.data()!;
              masterItemPrices.set(id, Number(data.purchase_price ?? data.cost_price ?? data.price ?? 0));
            }
          }
        }
      }
    }

    // 공급업체(Vendor)별로 그룹화
    const vendorGroups: Record<string, any[]> = {};
    neededMaterials.forEach((m: any) => {
      const vendorName = String(m.preferredVendorName || m.vendor_name || m.vendorName).trim();
      if (!vendorGroups[vendorName]) {
        vendorGroups[vendorName] = [];
      }
      vendorGroups[vendorName].push(m);
    });

    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const createdPoIds: string[] = [];
    const batch = db.batch();

    for (const [vendorName, items] of Object.entries(vendorGroups)) {
      const poRef = companyRef.collection('PurchaseOrders').doc();
      const poNo = `PO-${dateStr}-${Math.floor(1000 + Math.random() * 9000)}`;

      let totalAmount = 0;
      const mappedItems = items.map((it: any) => {
        const orderQty = Number(it.moqRoundedQty ?? it.netRequiredQty);
        const itemId = it.itemId || it.item_id || '';
        // 클라이언트가 보낸 단가는 무시하고 서버의 품목 마스터 매입가로 강제 적용
        const unitPrice = masterItemPrices.has(itemId)
          ? (masterItemPrices.get(itemId) || 0)
          : Number(it.master_price ?? it.cost_price ?? 0);
        const itemTotal = orderQty * unitPrice;
        totalAmount += itemTotal;

        return {
          item_id: itemId,
          item_name: it.itemName || it.name || '',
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
        status: 'SUBMITTED',
        total_amount: totalAmount,
        items: mappedItems,
        memo: 'MRP II 자동 전개 기반 부족 자재 일괄 발주',
        created_by: uid,
        created_at: new Date(),
        updated_at: new Date()
      });

      createdPoIds.push(poNo);
    }

    // 멱등성 키 기록
    batch.set(idempotencyRef, {
      createdPoCount: createdPoIds.length,
      poNumbers: createdPoIds,
      processed_at: new Date().toISOString(),
      created_by: uid
    });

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
