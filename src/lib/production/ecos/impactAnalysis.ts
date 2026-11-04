import {
  EcoImpactOrder,
  EcoImpactPo,
  EcoImpactParentAssembly,
  EcoImpactStockDetail,
  EcoImpactSummary
} from './types';

export interface ImpactBomInput {
  id: string;
  product_name: string;
  product_code?: string;
  current_rev?: string;
  materials: Array<{
    name: string;
    sku_code?: string;
    item_id?: string;
    qty: number;
    unit?: string;
  }>;
}

export interface ImpactOrderInput {
  id: string;
  order_no?: string;
  product_name: string;
  product_code?: string;
  canonical_code?: string;
  sku_code?: string;
  bom_rev?: string;
  status: string;
  quantity: number;
  materials?: Array<{ name: string; sku_code?: string; qty?: number }>;
}

export interface ImpactStockInput {
  item_id?: string;
  item_code?: string;
  sku_code?: string;
  product_name?: string;
  stock_qty: number;
  warehouse_id?: string;
  warehouse_name?: string;
}

export interface ImpactPoInput {
  id: string;
  po_no?: string;
  status: string;
  items: Array<{
    item_id?: string;
    sku_code?: string;
    name?: string;
    order_qty: number;
    received_qty?: number;
  }>;
}

export interface ImpactAnalysisParams {
  itemIds: string[];
  boms: ImpactBomInput[];
  productionOrders: ImpactOrderInput[];
  inventoryStocks: ImpactStockInput[];
  purchaseOrders: ImpactPoInput[];
  targetBomId?: string;
}

const TERMINAL_ORDER_STATUSES = new Set(['COMPLETED', 'CANCELLED', 'REJECTED']);
const TERMINAL_PO_STATUSES = new Set(['COMPLETED', 'CANCELLED', 'CLOSED', 'REJECTED']);

function normalizeToken(token?: string | null): string {
  return (token || '').trim().toLowerCase();
}

function matchesItem(candidateTokens: (string | undefined)[], targetSet: Set<string>): boolean {
  for (const t of candidateTokens) {
    const norm = normalizeToken(t);
    if (norm && targetSet.has(norm)) {
      return true;
    }
  }
  return false;
}

export function calculateEcoImpact(params: ImpactAnalysisParams): EcoImpactSummary {
  const targetTokens = new Set<string>(
    (params.itemIds || []).map(normalizeToken).filter(Boolean)
  );

  // 1. Affected Parent Assemblies (BOMs that contain the affected components)
  const affected_parents: EcoImpactParentAssembly[] = [];
  for (const bom of params.boms || []) {
    if (params.targetBomId && bom.id === params.targetBomId) {
      continue;
    }
    const matchedMaterials: string[] = [];
    for (const mat of bom.materials || []) {
      if (matchesItem([mat.name, mat.sku_code, mat.item_id], targetTokens)) {
        matchedMaterials.push(mat.name || mat.sku_code || 'unknown');
      }
    }
    if (matchedMaterials.length > 0) {
      affected_parents.push({
        bomId: bom.id,
        product_name: bom.product_name,
        product_code: bom.product_code,
        current_rev: bom.current_rev,
        matchedMaterials: Array.from(new Set(matchedMaterials))
      });
    }
  }

  // 2. Open Production Orders
  const open_orders: EcoImpactOrder[] = [];
  for (const order of params.productionOrders || []) {
    const isTerminal = TERMINAL_ORDER_STATUSES.has((order.status || '').toUpperCase());
    if (isTerminal) continue;

    const orderMatchesDirect = matchesItem(
      [order.product_name, order.product_code, order.canonical_code, order.sku_code],
      targetTokens
    );
    const orderMatchesMaterial = (order.materials || []).some((m) =>
      matchesItem([m.name, m.sku_code], targetTokens)
    );

    if (orderMatchesDirect || orderMatchesMaterial) {
      open_orders.push({
        orderId: order.id,
        orderNo: order.order_no,
        product_name: order.product_name,
        quantity: Number(order.quantity) || 0,
        status: order.status,
        bom_rev: order.bom_rev
      });
    }
  }

  // 3. Current Stock
  let stock_qty = 0;
  const stock_details: EcoImpactStockDetail[] = [];
  for (const stock of params.inventoryStocks || []) {
    if (matchesItem([stock.item_id, stock.item_code, stock.sku_code, stock.product_name], targetTokens)) {
      const qty = Number(stock.stock_qty) || 0;
      stock_qty += qty;
      stock_details.push({
        itemId: stock.item_id || stock.sku_code || stock.product_name || 'unknown',
        name: stock.product_name,
        qty,
        warehouseName: stock.warehouse_name
      });
    }
  }

  // 4. Open Purchase Orders (POs)
  const open_pos: EcoImpactPo[] = [];
  for (const po of params.purchaseOrders || []) {
    const isTerminal = TERMINAL_PO_STATUSES.has((po.status || '').toUpperCase());
    if (isTerminal) continue;

    for (const item of po.items || []) {
      if (matchesItem([item.item_id, item.sku_code, item.name], targetTokens)) {
        const orderQty = Number(item.order_qty) || 0;
        const receivedQty = Number(item.received_qty) || 0;
        const remainingQty = Math.max(0, orderQty - receivedQty);
        if (remainingQty > 0) {
          open_pos.push({
            poId: po.id,
            poNo: po.po_no,
            status: po.status,
            itemId: item.item_id || item.sku_code || item.name || 'item',
            remainingQty
          });
        }
      }
    }
  }

  return {
    open_orders,
    stock_qty,
    open_pos,
    stock_details,
    affected_parents,
    summary: {
      openOrderCount: open_orders.length,
      totalStockQty: stock_qty,
      openPoCount: open_pos.length,
      affectedParentCount: affected_parents.length
    }
  };
}
