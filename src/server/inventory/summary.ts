import { PoolClient } from 'pg';
import type { InventorySummaryQuery, InventorySummaryResult } from './types';

export async function getInventorySummary(
  client: PoolClient,
  companyId: string,
  query: InventorySummaryQuery
): Promise<InventorySummaryResult> {
  const result: InventorySummaryResult = { company_id: companyId };
  const type = query.type || 'warehouse';

  if (type === 'warehouse') {
    const whRes = await client.query(
      `SELECT w.id as warehouse_id, w.name as warehouse_name,
              COUNT(DISTINCT b.item_id)::int as total_items,
              COALESCE(SUM(b.on_hand), 0)::float as total_on_hand
       FROM app.warehouse w
       LEFT JOIN app.stock_location l ON l.warehouse_id = w.id AND l.company_id = w.company_id AND l.cancelled_at IS NULL
       LEFT JOIN app.stock_balance b ON b.location_id = l.id AND b.company_id = w.company_id
       WHERE w.company_id = $1 AND w.cancelled_at IS NULL
         AND ($2::uuid IS NULL OR w.id = $2::uuid)
       GROUP BY w.id, w.name
       ORDER BY w.name ASC`,
      [companyId, query.warehouse_id || null]
    );
    result.warehouse_summary = whRes.rows.map((r) => ({
      warehouse_id: r.warehouse_id,
      warehouse_name: r.warehouse_name,
      total_items: Number(r.total_items),
      total_on_hand: Number(r.total_on_hand),
    }));
  }

  if (type === 'shorts') {
    const shortsRes = await client.query(
      `SELECT i.id as item_id, i.sku, i.name,
              COALESCE(w.id, '00000000-0000-0000-0000-000000000000'::uuid) as warehouse_id,
              COALESCE(SUM(b.on_hand), 0)::float as on_hand,
              COALESCE(i.safety_stock_qty, 0)::float as safety_stock_qty,
              (COALESCE(i.safety_stock_qty, 0) - COALESCE(SUM(b.on_hand), 0))::float as shortage_qty
       FROM app.item i
       LEFT JOIN app.stock_balance b ON b.item_id = i.id AND b.company_id = i.company_id
       LEFT JOIN app.stock_location l ON l.id = b.location_id
       LEFT JOIN app.warehouse w ON w.id = l.warehouse_id
       WHERE i.company_id = $1 AND i.cancelled_at IS NULL
         AND i.safety_stock_qty IS NOT NULL AND i.safety_stock_qty > 0
         AND ($2::uuid IS NULL OR i.id = $2::uuid)
       GROUP BY i.id, i.sku, i.name, i.safety_stock_qty, w.id
       HAVING COALESCE(SUM(b.on_hand), 0) < i.safety_stock_qty
       ORDER BY shortage_qty DESC`,
      [companyId, query.item_id || null]
    );
    result.shorts = shortsRes.rows.map((r) => ({
      item_id: r.item_id,
      sku: r.sku,
      name: r.name,
      warehouse_id: r.warehouse_id,
      on_hand: Number(r.on_hand),
      safety_stock_qty: Number(r.safety_stock_qty),
      shortage_qty: Number(r.shortage_qty),
    }));
  }

  if (type === 'serials') {
    const serialsRes = await client.query(
      `SELECT s.id as serial_id, s.serial_no, s.item_id, i.name as item_name,
              s.status, s.lot_id, l.lot_no
       FROM app.inventory_serial s
       JOIN app.item i ON i.id = s.item_id
       LEFT JOIN app.inventory_lot l ON l.id = s.lot_id
       WHERE s.company_id = $1 AND s.cancelled_at IS NULL
         AND ($2::uuid IS NULL OR s.item_id = $2::uuid)
       ORDER BY s.serial_no ASC`,
      [companyId, query.item_id || null]
    );
    result.serials = serialsRes.rows.map((r) => ({
      serial_id: r.serial_id,
      serial_no: r.serial_no,
      item_id: r.item_id,
      item_name: r.item_name,
      status: r.status,
      location_id: null,
      lot_no: r.lot_no || null,
    }));
  }

  return result;
}
