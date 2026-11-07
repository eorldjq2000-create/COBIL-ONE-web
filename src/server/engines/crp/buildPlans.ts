import { CrpInputError, type CrpOperation, type CrpPlan } from './types';
import { decimal } from './calcDecimal';

interface Requirement {
  id: string; item_id: string; requirement_date: string; gross_quantity: string;
  net_quantity: string; proposed_action: string;
}
interface Order {
  id: string; item_id: string; routing_id: string | null; planned_quantity: string;
  due_date: string | null; status: string; mrp_requirement_id: string | null;
}
interface Routing { id: string; item_id: string | null; status: string }

export function buildPlans(requirements: Requirement[], orders: Order[], routings: Routing[],
  operations: CrpOperation[], startDate: string) {
  const plans: CrpPlan[] = [];
  const fixed = (quantity: bigint) => `${quantity / BigInt(1000000)}.${
    (quantity % BigInt(1000000)).toString().padStart(6, '0')}`;
  for (const req of requirements) {
    const net = decimal(req.net_quantity, 6);
    decimal(req.gross_quantity, 6);
    const action = req.proposed_action.trim().toUpperCase();
    if (['PURCHASE', 'BUY', 'NONE'].includes(action)) continue;
    if (!['PRODUCE', 'MAKE', 'PRODUCTION'].includes(action)) throw new CrpInputError();
    const converted = orders.filter((o) => o.mrp_requirement_id === req.id);
    if (converted.some((o) => o.item_id !== req.item_id)) throw new CrpInputError();
    const assigned = converted.reduce((sum, o) => sum + decimal(o.planned_quantity, 6), BigInt(0));
    const remaining = net > assigned ? net - assigned : BigInt(0);
    if (!remaining) continue;
    const candidates = routings.filter((r) => r.item_id === req.item_id && r.status === 'RELEASED');
    if (candidates.length !== 1) throw new CrpInputError();
    plans.push({ id: req.id, routing_id: candidates[0].id,
      quantity: fixed(remaining), scheduled_date: req.requirement_date });
  }
  for (const order of orders) {
    if (order.status === 'COMPLETED') continue;
    const routing = routings.find((r) => r.id === order.routing_id && r.status === 'RELEASED');
    if (!routing || (routing.item_id && routing.item_id !== order.item_id)) throw new CrpInputError();
    if (decimal(order.planned_quantity, 6) === BigInt(0)) throw new CrpInputError();
    plans.push({ id: order.id, routing_id: routing.id, quantity: order.planned_quantity,
      scheduled_date: order.due_date || startDate });
  }
  const used = new Set(plans.map((plan) => plan.routing_id));
  return { plans, usedOperations: operations.filter((op) => used.has(op.routing_id)) };
}
