import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { db } from '@/lib/firebaseAdmin';
import { checkWritePermission } from '@/utils/permissions';
import { NextRequest, NextResponse } from 'next/server';
import { listCompanyItems } from '@/lib/inventory/companyItems';
import type { PurchaseOrderPayload } from '@/validators/scm.schema';
import { PurchaseService } from '@/services/purchase.service';
import { resolveVendors, type ResolvedVendor } from './vendorResolve';
import { findContractPrice } from '@/lib/scm/priceMasterEngine';
import type { VendorItemPriceContract } from '@/types/priceMaster';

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

    const neededMaterials = materials.filter((m: any) => {
      const rawQty = m.moqRoundedQty ?? m.netRequiredQty;
      return rawQty != null && rawQty > 0;
    });

    if (neededMaterials.length === 0) {
      return NextResponse.json({ error: '부족한 수량이 있는 자재가 없습니다.' }, { status: 400 });
    }

    for (const m of neededMaterials) {
      const orderQty = m.moqRoundedQty ?? m.netRequiredQty;
      if (typeof orderQty !== 'number' || !Number.isInteger(orderQty) || orderQty <= 0) {
        return NextResponse.json({ error: '발주 수량은 양의 정수여야 합니다.' }, { status: 400 });
      }
    }

    const resolvedVendorMap = await resolveVendors(db, company_code, neededMaterials);
    const validMaterialsWithVendor: { item: any; vendor: ResolvedVendor }[] = [];
    const excludedItems: string[] = [];

    neededMaterials.forEach((m: any, idx: number) => {
      const resolved = resolvedVendorMap.get(idx);
      if (resolved && resolved.vendorId) {
        validMaterialsWithVendor.push({ item: m, vendor: resolved });
      } else {
        const matName = String(m.itemName || m.name || '자재').trim();
        excludedItems.push(matName);
      }
    });

    if (validMaterialsWithVendor.length === 0) {
      const firstExcluded = excludedItems[0] || '자재';
      return NextResponse.json({
        error: `[${firstExcluded}] 거래처 정보가 누락되었습니다. 품목에 실제 거래처를 지정하세요.`
      }, { status: 400 });
    }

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

    const contractsSnap = await companyRef
      .collection('PriceContracts')
      .where('is_active', '==', true)
      .limit(1000)
      .get();
    const contracts = contractsSnap.docs.map((doc: any) => doc.data() as VendorItemPriceContract);

    const vendorGroups: Record<string, { vendor: ResolvedVendor; items: any[] }> = {};
    for (const { item, vendor } of validMaterialsWithVendor) {
      if (!vendorGroups[vendor.vendorId]) {
        vendorGroups[vendor.vendorId] = { vendor, items: [] };
      }
      vendorGroups[vendor.vendorId].items.push(item);
    }

    const createdPoIds: string[] = [];
    const batch = db.batch();

    for (const [vendorId, group] of Object.entries(vendorGroups)) {
      const { vendor, items } = group;
      const vendorName = vendor.vendorName;
      const mappedItems = items.map((it: any) => {
        const orderQty = Number(it.moqRoundedQty ?? it.netRequiredQty);
        const itemId = String(it.itemId || it.item_id || '').trim();
        const contract = findContractPrice(contracts, vendorId, itemId);
        const masterPrice = masterItemPrices.has(itemId)
          ? (masterItemPrices.get(itemId) || 0)
          : (it.sku_code && masterItemPrices.has(it.sku_code)
            ? (masterItemPrices.get(it.sku_code) || 0)
            : Number(it.master_price ?? it.cost_price ?? 0));
        const unitPrice = contract ? contract.contract_unit_price : masterPrice;
        const itemTotal = orderQty * unitPrice;

        const mapped = {
          item_id: itemId,
          item_name: String(it.itemName || it.name || '자재').trim(),
          ...(it.leadTimeDays ? { spec: `리드타임: ${it.leadTimeDays}일` } : {}),
          quantity: orderQty,
          order_qty: orderQty,
          price: unitPrice,
          unit_price: unitPrice,
          total_price: itemTotal
        };
        Object.defineProperty(mapped, 'price_source', { value: contract ? 'CONTRACT' : 'MASTER', enumerable: false, writable: true });
        return mapped;
      });

      const firstItem = items[0] || {};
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
      poNumbers: createdPoIds,
      excludedCount: excludedItems.length,
      excludedItems
    });
  } catch (error: any) {
    return apiError(error);
  }
}
