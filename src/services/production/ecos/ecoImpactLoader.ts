import { Firestore } from 'firebase-admin/firestore';
import { calculateEcoImpact, ImpactBomInput, ImpactOrderInput, ImpactStockInput, ImpactPoInput } from '@/lib/production/ecos/impactAnalysis';
import { EcoImpactSummary } from '@/lib/production/ecos/types';

export async function loadEcoImpactData(
  adminDb: Firestore,
  company_code: string,
  params: {
    itemIds: string[];
    targetBomId?: string;
  }
): Promise<EcoImpactSummary> {
  const companyRef = adminDb.collection('Companies').doc(company_code);

  // 1. Fetch BOMs
  const bomsSnap = await companyRef.collection('BOM').get();
  const boms: ImpactBomInput[] = bomsSnap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      product_name: data.product_name || '',
      product_code: data.product_code || '',
      current_rev: data.current_rev || '',
      materials: Array.isArray(data.materials) ? data.materials : []
    };
  });

  // 2. Fetch active ProductionOrders
  const ordersSnap = await companyRef
    .collection('ProductionOrders')
    .where('status', 'in', ['PLANNED', 'IN_PROGRESS', 'CONFIRMED', 'RELEASED'])
    .get()
    .catch(async () => {
      // fallback in case 'in' query has no index or empty
      const allOrders = await companyRef.collection('ProductionOrders').limit(200).get();
      return allOrders;
    });

  const productionOrders: ImpactOrderInput[] = ordersSnap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      order_no: data.order_no || d.id,
      product_name: data.product_name || '',
      product_code: data.product_code || '',
      canonical_code: data.canonical_code || '',
      sku_code: data.sku_code || '',
      bom_rev: data.bom_rev,
      status: data.status || 'PLANNED',
      quantity: Number(data.quantity) || 0,
      materials: Array.isArray(data.materials) ? data.materials : []
    };
  });

  // 3. Fetch Inventory Stocks
  const inventoryStocks: ImpactStockInput[] = [];
  const itemsSnap = await companyRef.collection('Items').limit(300).get().catch(() => ({ docs: [] }));
  for (const doc of itemsSnap.docs) {
    const data = doc.data();
    inventoryStocks.push({
      item_id: doc.id,
      item_code: data.item_code,
      sku_code: data.sku_code,
      product_name: data.name || data.item_name || data.product_name,
      stock_qty: Number(data.stock_qty || data.current_stock || data.qty) || 0,
      warehouse_name: data.warehouse_name || data.location
    });
  }

  // 4. Fetch PurchaseOrders
  const posSnap = await companyRef
    .collection('PurchaseOrders')
    .where('status', 'in', ['ORDERED', 'PENDING', 'APPROVED', 'PARTIAL', 'WAITING'])
    .get()
    .catch(async () => {
      return companyRef.collection('PurchaseOrders').limit(100).get().catch(() => ({ docs: [] }));
    });

  const purchaseOrders: ImpactPoInput[] = posSnap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      po_no: data.po_no || data.order_number || d.id,
      status: data.status || 'PENDING',
      items: Array.isArray(data.items) ? data.items : []
    };
  });

  return calculateEcoImpact({
    itemIds: params.itemIds,
    targetBomId: params.targetBomId,
    boms,
    productionOrders,
    inventoryStocks,
    purchaseOrders
  });
}
