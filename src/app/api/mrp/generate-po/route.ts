import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { db } from '@/lib/firebaseAdmin';
import { checkWritePermission } from '@/utils/permissions';
import { NextRequest, NextResponse } from 'next/server';
import { listCompanyItems } from '@/lib/inventory/companyItems';
import type { PurchaseOrderPayload } from '@/validators/scm.schema';
import { PurchaseService } from '@/services/purchase.service';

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

    const callerRole = authResult.userData.role as string | undefined;
    const isMasterOrAdmin = callerRole === 'master' || callerRole === 'admin';
    const canWrite =
      isMasterOrAdmin ||
      (await checkWritePermission(uid, company_code, 'canWriteProduction', db)) ||
      (await checkWritePermission(uid, company_code, 'canManageWarehouse', db));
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

    // 서버가 품목 원장 매입가 조회 (클라이언트 단가 무시)
    const companyItems = await listCompanyItems(db, company_code);
    const masterItemPrices = new Map<string, number>();
    for (const it of companyItems) {
      const d = it.data;
      const p = Number(d.purchase_price ?? d.cost_price ?? d.price ?? 0);
      const keys = [it.id];
      if (typeof d.sku_code === 'string' && d.sku_code) keys.push(d.sku_code);
      for (const k of keys) {
        if (!masterItemPrices.has(k)) masterItemPrices.set(k, p);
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

    const createdPoIds: string[] = [];
    const batch = db.batch();

    for (const [vendorName, items] of Object.entries(vendorGroups)) {
      const mappedItems = items.map((it: any) => {
        const orderQty = Number(it.moqRoundedQty ?? it.netRequiredQty);
        const itemId = String(it.itemId || it.item_id || '').trim();
        const unitPrice = masterItemPrices.has(itemId)
          ? (masterItemPrices.get(itemId) || 0)
          : (it.sku_code && masterItemPrices.has(it.sku_code)
            ? (masterItemPrices.get(it.sku_code) || 0)
            : Number(it.master_price ?? it.cost_price ?? 0));
        const itemTotal = orderQty * unitPrice;

        return {
          item_id: itemId,
          item_name: String(it.itemName || it.name || '자재').trim(),
          ...(it.leadTimeDays ? { spec: `리드타임: ${it.leadTimeDays}일` } : {}),
          quantity: orderQty,
          order_qty: orderQty,
          price: unitPrice,
          unit_price: unitPrice,
          total_price: itemTotal
        };
      });

      const firstItem = items[0] || {};
      const vendorId = String(firstItem.preferredVendorId || firstItem.vendor_id || firstItem.vendorId || vendorName).trim();
      const rawDate = firstItem.suggestedOrderDate;
      const expectedDate = (typeof rawDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawDate))
        ? rawDate
        : new Date().toISOString().slice(0, 10);

      const vendorSafeKey = vendorName.replace(/[\/\\:]/g, '_');
      const payload: PurchaseOrderPayload = {
        idempotency_key: `mrp:${company_code}:${idempotencyKey}:${vendorSafeKey}`,
        vendor_id: vendorId,
        vendor_name: vendorName,
        branch_id: userBranch,
        expected_date: expectedDate,
        items: mappedItems
      };

      const poId = await PurchaseService.createOrder(company_code, payload, uid);
      createdPoIds.push(poId);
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
