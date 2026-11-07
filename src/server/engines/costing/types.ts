export type ComponentType = 'MATERIAL' | 'LABOR' | 'EXPENSE' | 'OVERHEAD';
export interface Order {
  id: string; branch_id: string | null; item_id: string; planned_quantity: string; status: string;
}
export interface Material {
  id: string; branch_id: string | null; production_order_id: string; item_id: string;
  actual_quantity: string | null; stock_movement_id: string | null;
}
export interface Output {
  id: string; branch_id: string | null; production_order_id: string; item_id: string;
  output_type: string; quantity: string; stock_movement_id: string | null;
}
export interface Operation {
  id: string; branch_id: string | null; production_order_id: string;
  ended_on: string | null; started_on: string | null; labor_minutes: string | null;
}
export interface Movement {
  id: string; branch_id: string | null; item_id: string; source_id: string;
  from_location_id: string | null; to_location_id: string | null;
  quantity: string; amount_krw: string; movement_date: string; status: string;
  movement_type: string; source_type: string;
  correction_of_id: string | null; cancelled_at: string | null;
}
export interface WipEvent {
  id: string; branch_id: string | null; production_order_id: string; event_type: string;
  amount_krw: string; occurred_on: string;
  source_type: string; source_id: string;
}
export interface Sources {
  orders: Order[]; materials: Material[]; outputs: Output[];
  operations: Operation[]; movements: Movement[]; events: WipEvent[];
}
export interface Opening {
  production_order_id: string; component_type: ComponentType; wip_amount_krw: string;
  allocation_basis: { completed_to_date: string };
}
export interface OrderInput {
  id: string; itemId: string; branchId: string | null;
  planned: string; before: string; completed: string; minutes: string;
  material: bigint; expense: bigint;
  opening: Record<ComponentType, bigint>;
}
export interface ComponentResult {
  orderId: string; itemId: string; type: ComponentType; amount: bigint;
  finished: bigint; wip: bigint; standard: bigint; variance: bigint;
  basis: Record<string, string>;
}
