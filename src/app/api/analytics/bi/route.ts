import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import { isExcludedSalesStatus } from '@/lib/sales/salesAggregation';
import { listCompanyItems } from '@/lib/inventory/companyItems';
import { readBranchSwitch, filterByScope } from '@/lib/branch/serverScope';
import { branchScope } from '@/lib/branch/branchScope';
import { getPendingPurchaseOrderQtyMap } from './pendingPo';

export interface BiProductMargin {
  product_id: string;
  product_name: string;
  sales_amount: number;
  total_qty: number;
  cost_amount: number | null;
  margin_amount: number | null;
  margin_rate: number | null;
  current_stock_qty?: number;
  lead_time_days?: number;
  pending_po_qty?: number;
}

export async function GET(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.userData || !auth.uid) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }
    const company_code = auth.userData.company_code;
    if (!company_code) return NextResponse.json({ error: 'No company associated' }, { status: 400 });

    const adminDb = getAdminDb();
    const canSales = await checkViewPermission(auth.uid, company_code, 'canViewSales', adminDb, auth.userData);
    if (!canSales) {
      return NextResponse.json({ error: '영업 조회 권한이 없습니다.' }, { status: 403 });
    }
    const canFinance = await checkViewPermission(auth.uid, company_code, 'canViewFinance', adminDb, auth.userData);

    const switchOn = await readBranchSwitch(adminDb, company_code);
    const scope = branchScope(auth.userData, switchOn);

    const ninetyDaysAgoIso = new Date(Date.now() - 90 * 86400000).toISOString();
    const companyRef = adminDb.collection('Companies').doc(company_code);
    const soCol = companyRef.collection('SalesOrders');
    const ordersSnap = await soCol.orderBy('created_at', 'desc').limit(500).get().catch(() => soCol.limit(500).get());

    const productMap = new Map<string, { product_id: string; product_name: string; sales_amount: number; total_qty: number }>();

    for (const doc of ordersSnap.docs) {
      const data = doc.data();
      if (scope !== 'ALL' && filterByScope([data], scope).length === 0) continue;
      if (isExcludedSalesStatus(data.status)) continue;
      const orderDateIso = typeof data.created_at === 'string' ? data.created_at : data.created_at?.toDate?.()?.toISOString();
      if (orderDateIso && orderDateIso < ninetyDaysAgoIso) continue;

      let extractedItems: Array<{ item_id?: string; item_name?: string; qty: number; price: number; total_price?: number }> = [];
      try {
        const subSnap = await doc.ref.collection('Items').get();
        if (!subSnap.empty) {
          subSnap.forEach((it) => {
            const idata = it.data();
            extractedItems.push({
              item_id: idata.item_id || idata.id || it.id,
              item_name: idata.item_name || idata.name,
              qty: Number(idata.quantity ?? idata.qty ?? 1),
              price: Number(idata.price ?? idata.unit_price ?? 0),
              total_price: idata.total_price !== undefined ? Number(idata.total_price) : undefined,
            });
          });
        }
      } catch { /* empty */ }

      if (extractedItems.length === 0 && Array.isArray(data.items)) {
        data.items.forEach((item: any) => {
          extractedItems.push({
            item_id: item.item_id || item.id || item.product_id,
            item_name: item.item_name || item.name || item.product_name,
            qty: Number(item.quantity ?? item.qty ?? 1),
            price: Number(item.price ?? item.unit_price ?? 0),
            total_price: item.total_price !== undefined ? Number(item.total_price) : undefined,
          });
        });
      }

      for (const it of extractedItems) {
        const pId = it.item_id || it.item_name || 'UNKNOWN';
        const pName = it.item_name || it.item_id || '미등록 품목';
        const qty = it.qty || 1;
        const lineSales = it.total_price !== undefined ? it.total_price : it.price * qty;
        const existing = productMap.get(pId) || { product_id: pId, product_name: pName, sales_amount: 0, total_qty: 0 };
        existing.sales_amount += lineSales;
        existing.total_qty += qty;
        productMap.set(pId, existing);
      }
    }

    const companyItems = await listCompanyItems(adminDb, company_code).catch(() => null);
    const costMap = new Map<string, number | null>();
    const stockMap = new Map<string, number>();
    const leadTimeMap = new Map<string, number>();
    companyItems?.forEach((item) => {
      const idata = item.data;
      const rawCost = idata.purchase_price ?? idata.cost_price ?? idata.moving_average_cost ?? idata.unit_cost ?? idata.price;
      const costVal = rawCost !== undefined && rawCost !== null && !isNaN(Number(rawCost)) ? Number(rawCost) : null;
      const stockVal = Number(idata.quantity ?? idata.current_stock ?? 0);
      const leadVal = Number(idata.lead_time_days ?? idata.lead_time ?? 7);
      const keys = [item.id, idata.item_id, idata.sku_code, idata.item_name].filter(Boolean).map(String);
      keys.forEach((k) => {
        costMap.set(k, costVal);
        stockMap.set(k, (stockMap.get(k) || 0) + (isNaN(stockVal) ? 0 : stockVal));
        if (!isNaN(leadVal) && leadVal > 0) leadTimeMap.set(k, leadVal);
      });
    });

    const pendingPoMap = await getPendingPurchaseOrderQtyMap(companyRef);

    const products: BiProductMargin[] = Array.from(productMap.values()).map((p) => {
      const unitCost = costMap.has(p.product_id) ? costMap.get(p.product_id)! : costMap.get(p.product_name) ?? null;
      const currentStock = stockMap.get(p.product_id) ?? stockMap.get(p.product_name) ?? 0;
      const leadTimeDays = leadTimeMap.get(p.product_id) ?? leadTimeMap.get(p.product_name) ?? 7;
      const pendingPo = pendingPoMap.get(p.product_id) ?? pendingPoMap.get(p.product_name) ?? 0;
      const base = { ...p, current_stock_qty: currentStock, lead_time_days: leadTimeDays, pending_po_qty: pendingPo };
      if (canFinance && unitCost !== null && unitCost !== undefined) {
        const costAmount = Math.round(unitCost * p.total_qty);
        const marginAmount = p.sales_amount - costAmount;
        const marginRate = p.sales_amount > 0 ? Math.round((marginAmount / p.sales_amount) * 100) : 0;
        return { ...base, cost_amount: costAmount, margin_amount: marginAmount, margin_rate: marginRate };
      }
      return { ...base, cost_amount: null, margin_amount: null, margin_rate: null };
    });

    products.sort((a, b) => b.sales_amount - a.sales_amount);
    return NextResponse.json({ success: true, products });
  } catch (err: any) {
    return apiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.userData || !auth.uid) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }
    const { uid, userData } = auth;
    const company_code = userData.company_code;
    if (!company_code) return NextResponse.json({ error: 'No company associated' }, { status: 400 });

    const body = await req.json();
    // eslint-disable-next-line no-restricted-syntax -- 요청 페이로드 키 호환. 값은 테넌트 위장 탐지(403)에만 쓰고 저장하지 않는다
    const { companyCode: bodyCompanyCode, action, payload } = body || {};
    if (bodyCompanyCode && bodyCompanyCode !== company_code) return NextResponse.json({ error: 'TENANT_MISMATCH' }, { status: 403 });
    if (!action) return NextResponse.json({ error: '필수 파라미터 누락' }, { status: 400 });

    const adminDb = getAdminDb();
    const canWrite = await checkWritePermission(uid, company_code, 'canManageWarehouse', adminDb);
    if (!canWrite) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    if (action === 'DISPATCH_PURCHASE_RECOMMENDATION') {
      const { itemCode, recommendedQty, leadTimeDays } = payload || {};
      if (!itemCode || typeof recommendedQty !== 'number' || recommendedQty <= 0 || typeof leadTimeDays !== 'number' || leadTimeDays < 0) {
        return NextResponse.json({ error: 'Invalid payload parameters' }, { status: 400 });
      }
      const poQueueRef = adminDb.collection('Companies').doc(company_code).collection('PurchaseRecommendationQueue').doc();
      await poQueueRef.set({
        item_code: itemCode,
        recommended_qty: recommendedQty,
        lead_time_days: leadTimeDays,
        status: 'RECOMMENDED',
        created_at: new Date().toISOString(),
        created_by: uid,
      });
      return NextResponse.json({
        success: true,
        message: `자재 #${itemCode} (${recommendedQty} EA) 권장 구매 발주 알림이 구매팀에 푸시 디스패치되었습니다.`,
      });
    }

    return NextResponse.json({ error: 'Invalid BI Action' }, { status: 400 });
  } catch (err: any) {
    return apiError(err);
  }
}
