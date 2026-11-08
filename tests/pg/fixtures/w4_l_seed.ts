import crypto from 'node:crypto';
import type { LogisticsEnv } from './w4_l_env';
import { logisticsRequest } from './w4_l_env';
import { POST as receive } from '../../../src/app/api/v2/stock-receipts/route';
import { POST as createOrder } from '../../../src/app/api/v2/sales-orders/route';
import { POST as approveOrder } from '../../../src/app/api/v2/sales-orders/[id]/confirm/route';
import { POST as shipOrder } from '../../../src/app/api/v2/shipments/route';

export async function seedShipment(env: LogisticsEnv, quantities = [3, 2]) {
  const receipt = await receive(logisticsRequest(env, '/api/v2/stock-receipts', {
    item_id: env.seed.itemId, to_location_id: env.seed.locationId,
    quantity: 20, unit_price: 1000,
  }));
  if (receipt.status !== 201) throw new Error(`Receipt HTTP ${receipt.status}`);
  const response = await createOrder(logisticsRequest(env, '/api/v2/sales-orders', {
    party_id: env.seed.partyId,
    lines: quantities.map(quantity => ({ item_id: env.seed.itemId, quantity, unit_price: 1000 })),
  }));
  if (response.status !== 201) throw new Error(`Sales order HTTP ${response.status}`);
  const { order } = await response.json();
  const approved = await approveOrder(logisticsRequest(env, `/api/v2/sales-orders/${order.id}/confirm`, {}),
    { params: Promise.resolve({ id: order.id }) });
  if (approved.status !== 200) throw new Error(`Approval HTTP ${approved.status}`);
  const lines = await env.admin.query(
    'SELECT id, quantity FROM app.sales_order_line WHERE sales_order_id=$1 ORDER BY line_no', [order.id]);
  return { orderId: order.id as string, lines: lines.rows as { id: string; quantity: string }[],
    legacyBody: { sales_order_id: order.id, from_location_id: env.seed.locationId } };
}

export async function seedLot(env: LogisticsEnv, quantity: string) {
  const id = crypto.randomUUID();
  await env.admin.query(`INSERT INTO app.inventory_lot (id,company_id,item_id,lot_no)
    VALUES ($1,$2,$3,$4)`, [id, env.seed.companyAId, env.seed.itemId, `W4-${id}`]);
  await env.admin.query(`INSERT INTO app.stock_balance (company_id,item_id,location_id,lot_id,on_hand)
    VALUES ($1,$2,$3,$4,$5)`, [env.seed.companyAId, env.seed.itemId, env.seed.locationId, id, quantity]);
  return id;
}

export async function seedShipped(env: LogisticsEnv) {
  const seeded = await seedShipment(env);
  const response = await shipOrder(logisticsRequest(env, '/api/v2/shipments', seeded.legacyBody));
  if (response.status !== 201) throw new Error(`Shipment HTTP ${response.status}`);
  const { shipment } = await response.json();
  return shipment.id as string;
}

export async function seedDispatch(env: LogisticsEnv) {
  const driverId = crypto.randomUUID();
  const vehicleId = crypto.randomUUID();
  const dispatchId = crypto.randomUUID();
  await env.admin.query(`INSERT INTO app.driver(id,company_id,name) VALUES ($1,$2,'시험 기사')`,
    [driverId, env.seed.companyAId]);
  await env.admin.query(`INSERT INTO app.vehicle(id,company_id,plate_no,capacity) VALUES ($1,$2,$3,10)`,
    [vehicleId, env.seed.companyAId, `TEST-${vehicleId}`]);
  await env.admin.query(`INSERT INTO app.dispatch_sheet(id,company_id,document_no,driver_id,vehicle_id,dispatch_date)
    VALUES ($1,$2,$3,$4,$5,CURRENT_DATE)`,
  [dispatchId, env.seed.companyAId, `DSP-${dispatchId}`, driverId, vehicleId]);
  return { driverId, vehicleId, dispatchId };
}
