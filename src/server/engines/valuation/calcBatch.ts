import type { RoundingMode } from '@/server/finance/tax';
import { decimal, inbound, outbound, roundRatio, scaled, type ValuationState } from './calc';

export interface Movement {
  id: string;
  item_id: string;
  movement_date: string;
  quantity: string;
  amount_krw: string;
  from_location_id: string | null;
  to_location_id: string | null;
}

export interface CalculatedLayer {
  movement: Movement;
  quantity: string;
  unitCost: string;
  totalCost: string;
  balance: ValuationState;
}

// Endpoint direction matches app.process_stock_movement_balance (0001_init.sql:3776-3843).
// Same-scope transfers do not purchase or sell inventory.
export function calculateBatch(movements: Movement[], opening: Map<string, ValuationState>, mode: RoundingMode) {
  const states = new Map(opening);
  const rows: CalculatedLayer[] = [];
  let receipts = BigInt(0);
  let issues = BigInt(0);
  for (const movement of movements) {
    const previous = states.get(movement.item_id) ?? { quantity: '0', valueKrw: BigInt(0), averageCost: '0' };
    const quantity = scaled(movement.quantity, 6);
    const { from_location_id: from, to_location_id: to } = movement;
    if ((!from && !to) || from === to || quantity <= BigInt(0)) throw new Error('INVALID_MOVEMENT');
    let state = previous;
    let signedQuantity = '0.000000';
    let unitCost = previous.averageCost;
    let totalCost = BigInt(0);
    if (!from) {
      totalCost = BigInt(movement.amount_krw);
      state = inbound(previous, movement.quantity, totalCost, mode);
      unitCost = decimal(roundRatio(totalCost * BigInt('10000000000'), quantity, mode), 4);
      signedQuantity = decimal(quantity, 6);
      receipts += totalCost;
    } else if (!to) {
      const result = outbound(previous, movement.quantity, mode);
      state = result.state;
      totalCost = result.costKrw;
      signedQuantity = '-' + decimal(quantity, 6);
      issues += totalCost;
    } else if (quantity > scaled(previous.quantity, 6)) {
      throw new Error('INSUFFICIENT_INVENTORY');
    }
    states.set(movement.item_id, state);
    rows.push({ movement, quantity: signedQuantity, unitCost, totalCost: totalCost.toString(), balance: state });
  }
  let inventory = BigInt(0);
  for (const state of states.values()) inventory += state.valueKrw;
  return { rows, summary: { receipt_cost_krw: receipts.toString(), issue_cost_krw: issues.toString(),
    inventory_value_krw: inventory.toString() } };
}

export type BatchResult = ReturnType<typeof calculateBatch>;
