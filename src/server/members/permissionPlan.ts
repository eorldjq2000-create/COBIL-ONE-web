import type { UserPermissions } from '@/contexts/auth/types';
import type { W4ModuleId } from '@/server/modules/catalog';
import { RESOURCE_MODULES } from '@/server/modules/resourceModuleMap';
import { getResource } from '@/server/resources';

export type PlannedGrant = { action: string; resource_type: string };
export type StaffPermissionInput = Omit<UserPermissions, 'allowedBranches'>;

// 모듈 표(resourceModuleMap) 밖에서 권한 검사에 쓰이는 자원
const EXTRA: Partial<Record<W4ModuleId, readonly string[]>> = {
  F: ['budget_snapshot', 'exchange_rate'],
  I: ['inventory_valuation_run', 'stock_receipt'],
  S: ['ocr_extraction_log'],
};
const PAYROLL = ['payroll_run', 'payroll_result', 'payroll_result_line', 'pay_component', 'insurance_profile',
  'insurance_event', 'insurance_ledger', 'withholding_filing', 'year_end_settlement', 'payroll_severance_pay'];
const EVALUATION = ['evaluation', 'evaluation_cycle'];
const CLIENTS = ['party', 'party_site', 'party_contact', 'party_role', 'party_bank_account'];
const MASTER = ['item', 'uom', 'uom_conversion', 'item_template', 'item_barcode', 'org_unit'];
const WAREHOUSE = ['warehouse', 'stock_location', 'stock_balance', 'stock_movement', 'stock_movement_allocation',
  'inventory_lot', 'inventory_serial', 'inventory_reservation', 'inventory_count', 'inventory_count_line',
  'inventory_valuation_layer', 'inventory_valuation_run', 'stock_receipt', 'abc_xyz_analysis'];
// 키가 하나라도 켜진 직원 모두에게 주는 본인 업무 묶음(결재 처리는 담당자 본인만 된다: engines/approval/decision.ts)
const SELF_BASE: readonly PlannedGrant[] = [
  { action: 'read', resource_type: 'notification_inbox' }, { action: 'read', resource_type: 'message' },
  { action: 'create', resource_type: 'file_object' }, { action: 'read', resource_type: 'file_object' },
  { action: 'create', resource_type: 'helpdesk_ticket' }, { action: 'read', resource_type: 'helpdesk_ticket' },
  { action: 'read', resource_type: 'exchange_rate' }, { action: 'approve', resource_type: 'approval_instance' },
];

export function moduleResourceTypes(mod: W4ModuleId): string[] {
  const types = Object.entries(RESOURCE_MODULES)
    .filter(([, owner]) => owner === mod)
    .map(([name]) => getResource(name)?.resourceType)
    .filter((type): type is string => typeof type === 'string');
  return [...new Set([...types, ...(EXTRA[mod] ?? [])])].sort();
}

export function planGrants(p: StaffPermissionInput): PlannedGrant[] {
  const out = new Map<string, PlannedGrant>();
  const add = (actions: readonly string[], types: readonly string[]) => {
    for (const action of actions) for (const resource_type of types) out.set(`${action}|${resource_type}`, { action, resource_type });
  };
  const mods = (...ids: W4ModuleId[]) => ids.flatMap(moduleResourceTypes);
  const hrBase = mods('H').filter(type => !PAYROLL.includes(type) && !EVALUATION.includes(type));
  if (p.canViewSales) add(['read'], mods('S'));
  if (p.canWriteSales) add(['manage'], [...mods('S'), ...CLIENTS]);
  if (p.canViewOrders) add(['read'], mods('S', 'P'));
  if (p.canApproveOrders) add(['approve'], ['sales_order', 'purchase_order', 'purchase_requisition']);
  if (p.canWritePurchase) { add(['manage'], mods('P')); add(['submit'], ['purchase_order']); }
  if (p.canWriteLogistics) add(['manage'], mods('L', 'T'));
  if (p.canViewClients) add(['read'], CLIENTS);
  if (p.canViewTransactions) add(['read'], ['stock_movement', 'journal_entry']);
  if (p.canViewFinance) add(['read'], mods('F'));
  if (p.canWriteFinance) { add(['manage', 'approve'], mods('F')); add(['reopen'], ['accounting_period']); }
  if (p.canViewProduction) add(['read'], mods('N', 'Q'));
  if (p.canWriteProduction) add(['manage', 'approve'], mods('N', 'Q'));
  if (p.canViewLogistics) add(['read'], mods('L', 'T'));
  if (p.canViewHR) add(['read'], hrBase);
  if (p.canWriteHR) add(['manage', 'approve'], [...hrBase, 'org_unit']);
  if (p.canViewAllPayroll || p.payrollAlertEnabled) add(['read'], PAYROLL);
  if (p.canWriteHR && p.canViewAllPayroll) add(['manage', 'approve'], PAYROLL);
  if (p.canViewEvaluations) add(['read'], EVALUATION);
  if (p.canWriteHR && p.canViewEvaluations) add(['manage', 'approve'], EVALUATION);
  if (p.canViewApproval) add(['read'], mods('A'));
  if (p.canViewWarehouse) add(['read'], WAREHOUSE);
  if (p.receiveStockAlerts) add(['read'], ['stock_balance', 'stock_movement']);
  if (p.canManageWarehouse) {
    add(['manage'], [...WAREHOUSE, ...MASTER.filter(type => type !== 'org_unit')]);
    add(['approve', 'submit'], ['inventory_count']);
  }
  if (p.canManageEmployeeId) add(['manage'], ['employee']);
  if (out.size > 0) {
    add(['read'], MASTER);
    for (const grant of SELF_BASE) out.set(`${grant.action}|${grant.resource_type}`, grant);
  }
  return [...out.values()].sort((a, b) =>
    a.resource_type === b.resource_type ? a.action.localeCompare(b.action) : a.resource_type.localeCompare(b.resource_type));
}
