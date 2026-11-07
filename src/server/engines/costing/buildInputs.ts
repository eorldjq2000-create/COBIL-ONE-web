import { decimal, money, quantityString, RATE_SCALE, ZERO } from './calcMoney';
import { conflict } from './period';
import type { ComponentType, Movement, Opening, OrderInput, Sources } from './types';

export function buildInputs(sources: Sources, opening: Opening[], start: string, end: string) {
  const movements = new Map(sources.movements.map((row) => [row.id, row]));
  const used = new Set<string>();
  const orders = new Set(sources.orders.map((row) => row.id));
  if (opening.some((row) => BigInt(row.wip_amount_krw) !== ZERO && !orders.has(row.production_order_id))) {
    conflict('COSTING_OPENING_SOURCE_MISSING');
  }
  let overhead = ZERO;
  const inputs: OrderInput[] = [];
  for (const order of sources.orders) {
    let material = ZERO;
    let minutes = ZERO;
    let expense = ZERO;
    let before = ZERO;
    let completed = ZERO;
    let earlier = false;
    let active = false;
    const old = opening.filter((row) => row.production_order_id === order.id);
    const carry: Record<ComponentType, bigint> = { MATERIAL: ZERO, LABOR: ZERO, EXPENSE: ZERO, OVERHEAD: ZERO };
    for (const row of old) carry[row.component_type] = money(BigInt(row.wip_amount_krw));
    const scope = (branch: string | null) => {
      if (branch !== order.branch_id) conflict('COSTING_SOURCE_SCOPE');
    };
    const readMovement = (id: string | null, item: string, branch: string | null, inbound: boolean) => {
      if (!id || !movements.has(id)) conflict('COSTING_MOVEMENT_REQUIRED');
      const move = movements.get(id)!;
      if (move.movement_date > end) return null;
      scope(branch);
      scope(move.branch_id);
      if (used.has(id) || move.item_id !== item || move.source_id !== order.id || move.status !== 'POSTED' ||
        move.source_type !== 'production_order' || move.movement_type !== 'PRODUCTION' ||
        move.cancelled_at || move.correction_of_id || (inbound ? !move.to_location_id || move.from_location_id
          : !move.from_location_id || move.to_location_id)) conflict('COSTING_MOVEMENT_INVALID');
      used.add(id);
      markDate(move.movement_date);
      return move;
    };
    const markDate = (date: string) => {
      if (date < start) earlier = true;
      else active = true;
    };
    for (const row of sources.materials.filter((row) => row.production_order_id === order.id)) {
      if (!row.stock_movement_id && (row.actual_quantity === null || decimal(row.actual_quantity, 6) === ZERO)) continue;
      const move = readMovement(row.stock_movement_id, row.item_id, row.branch_id, false);
      if (!move) continue;
      if (row.actual_quantity === null || decimal(row.actual_quantity, 6) !== decimal(move.quantity, 6)) {
        conflict('COSTING_MATERIAL_QUANTITY');
      }
      const amount = movementAmount(move);
      if (move.movement_date >= start) material = money(material + amount);
    }
    for (const row of sources.outputs.filter((row) => row.production_order_id === order.id)) {
      const move = readMovement(row.stock_movement_id, row.item_id, row.branch_id, true);
      if (!move) continue;
      if (row.output_type !== 'PRODUCT' || row.item_id !== order.item_id ||
        decimal(row.quantity, 6) !== decimal(move.quantity, 6)) conflict('COSTING_OUTPUT_POLICY');
      if (move.movement_date < start) before += decimal(row.quantity, 6);
      else completed += decimal(row.quantity, 6);
    }
    for (const row of sources.operations.filter((row) => row.production_order_id === order.id)) {
      if ((row.ended_on && row.ended_on > end) || (!row.ended_on && row.started_on && row.started_on > end)) continue;
      if (!row.ended_on && row.labor_minutes === null) continue;
      scope(row.branch_id);
      if (!row.ended_on || row.labor_minutes === null || decimal(row.labor_minutes, 4) < ZERO ||
        (row.started_on && row.started_on > row.ended_on)) conflict('COSTING_OPERATION_INVALID');
      markDate(row.ended_on);
      if (row.ended_on >= start) minutes += decimal(row.labor_minutes, 4);
    }
    const eventKeys = new Set<string>();
    for (const row of sources.events.filter((row) => row.production_order_id === order.id)) {
      if (row.occurred_on > end) continue;
      scope(row.branch_id);
      if (!['EXPENSE', 'OVERHEAD'].includes(row.event_type)) conflict('COSTING_EVENT_POLICY');
      const key = JSON.stringify([row.event_type, row.source_type, row.source_id]);
      if (eventKeys.has(key)) conflict('COSTING_DUPLICATE_EVENT');
      eventKeys.add(key);
      const amount = money(BigInt(row.amount_krw));
      if (amount < ZERO) conflict('COSTING_NEGATIVE_COST');
      markDate(row.occurred_on);
      if (row.occurred_on >= start) {
        if (row.event_type === 'EXPENSE') expense = money(expense + amount);
        else overhead = money(overhead + amount);
      }
    }
    const carryTotal = Object.values(carry).reduce((sum, amount) => money(sum + amount), ZERO);
    if (!active && carryTotal === ZERO) continue;
    if (earlier && old.length !== 4) conflict('COSTING_OPENING_REQUIRED');
    if (old.some((row) => decimal(row.allocation_basis.completed_to_date, 6) !== before)) {
      conflict('COSTING_PRIOR_OUTPUT_CHANGED');
    }
    if (order.status === 'CANCELLED' || order.status === 'PLANNED') conflict('COSTING_ORDER_STATE');
    const planned = decimal(order.planned_quantity, 6);
    if (order.status === 'COMPLETED' && before + completed !== planned) conflict('COSTING_OUTPUT_REQUIRED');
    if (before + completed > planned || before >= planned) conflict('COSTING_OUTPUT_QUANTITY');
    const minutesText = `${minutes / RATE_SCALE}.${(minutes % RATE_SCALE).toString().padStart(4, '0')}`;
    inputs.push({ id: order.id, itemId: order.item_id, branchId: order.branch_id, planned: order.planned_quantity,
      before: quantityString(before), completed: quantityString(completed), minutes: minutesText,
      material, expense, opening: carry });
  }
  if (sources.movements.some((row) => row.movement_date <= end && row.status === 'POSTED' && !used.has(row.id))) {
    conflict('COSTING_UNLINKED_MOVEMENT');
  }
  if (!inputs.length) conflict('COSTING_EMPTY_PERIOD');
  return { inputs, overhead };
}

function movementAmount(move: Movement) {
  const amount = money(BigInt(move.amount_krw));
  if (amount < ZERO) conflict('COSTING_NEGATIVE_COST');
  return amount;
}
