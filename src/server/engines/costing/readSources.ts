import type { PoolClient } from 'pg';
import type { Material, Movement, Operation, Order, Output, Sources, WipEvent } from './types';

export async function readSources(client: PoolClient, company: string, branch: string | null): Promise<Sources> {
  const orders = (await client.query<Order>(`SELECT id,branch_id,item_id,planned_quantity::text,status
    FROM app.production_order WHERE company_id=$1 AND ($2::uuid IS NULL OR branch_id=$2)
    AND cancelled_at IS NULL ORDER BY id FOR UPDATE`, [company, branch])).rows;
  const ids = orders.map((order) => order.id);
  const params = [company, ids];
  const materials = (await client.query<Material>(`SELECT id,branch_id,production_order_id,item_id,
    actual_quantity::text,stock_movement_id FROM app.production_material
    WHERE company_id=$1 AND production_order_id=ANY($2::uuid[]) AND cancelled_at IS NULL FOR UPDATE`, params)).rows;
  const outputs = (await client.query<Output>(`SELECT id,branch_id,production_order_id,item_id,
    output_type,quantity::text,stock_movement_id FROM app.production_output
    WHERE company_id=$1 AND production_order_id=ANY($2::uuid[]) AND cancelled_at IS NULL FOR UPDATE`, params)).rows;
  const operations = (await client.query<Operation>(`SELECT id,branch_id,production_order_id,
    to_char(ended_at AT TIME ZONE 'Asia/Seoul','YYYY-MM-DD') AS ended_on,
    to_char(started_at AT TIME ZONE 'Asia/Seoul','YYYY-MM-DD') AS started_on,labor_minutes::text
    FROM app.production_operation WHERE company_id=$1 AND production_order_id=ANY($2::uuid[])
    AND cancelled_at IS NULL FOR UPDATE`, params)).rows;
  const events = (await client.query<WipEvent>(`SELECT id,branch_id,production_order_id,event_type,amount_krw::text,source_type,source_id,
    to_char(occurred_at AT TIME ZONE 'Asia/Seoul','YYYY-MM-DD') AS occurred_on FROM app.wip_event
    WHERE company_id=$1 AND production_order_id=ANY($2::uuid[]) AND cancelled_at IS NULL FOR UPDATE`, params)).rows;
  const moveIds = [...materials, ...outputs].flatMap((row) => row.stock_movement_id ? [row.stock_movement_id] : []);
  const movements = (await client.query<Movement>(`SELECT id,branch_id,item_id,source_id,from_location_id,
    to_location_id,quantity::text,amount_krw::text,movement_date::text,status,correction_of_id,cancelled_at,
    source_type,movement_type FROM app.stock_movement
    WHERE company_id=$1 AND (id=ANY($2::uuid[]) OR source_id=ANY($3::uuid[])) FOR UPDATE`, [company, moveIds, ids])).rows;
  return { orders, materials, outputs, operations, events, movements };
}
