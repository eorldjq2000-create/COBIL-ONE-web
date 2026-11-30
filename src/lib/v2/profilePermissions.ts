import type { UserPermissions } from '@/contexts/auth/types';
import type { CompanyProfile, ProfilePermission } from './profile';
import { grantActionCovers } from '@/lib/authz/actionMatches';

// v2의 자원/행위 권한을 기존 화면의 기능별 불리언으로 요약한다. 미설정은 모두 false다.
const resources: Record<Exclude<keyof UserPermissions, 'allowedBranches'>, readonly string[]> = {
  canViewClients: ['party'], canViewOrders: ['sales_order', 'purchase_order'],
  canApproveOrders: ['sales_order', 'purchase_order'], canViewTransactions: ['journal_entry', 'stock_movement'],
  canViewFinance: ['journal_entry', 'journal_line', 'account', 'bank_transaction', 'tax_invoice'],
  canViewSales: ['sales_order', 'sales_quotation', 'party', 'shipment'],
  canViewProduction: ['production_order', 'bom'],
  canViewLogistics: ['stock_movement', 'warehouse', 'shipment'],
  canViewHR: ['employee', 'employment_contract', 'payroll_run', 'payroll_result', 'attendance_event'],
  canViewApproval: ['approval_instance', 'approval_action'],
  canWriteFinance: ['journal_entry', 'journal_line', 'bank_transaction', 'tax_invoice'],
  canWriteSales: ['sales_order', 'sales_quotation', 'party', 'shipment'],
  canWritePurchase: ['purchase_order', 'purchase_requisition', 'goods_receipt'],
  canWriteLogistics: ['shipment', 'dispatch_sheet', 'import_shipment'],
  canWriteProduction: ['production_order', 'bom'],
  canWriteHR: ['employee', 'employment_contract', 'payroll_run', 'payroll_result', 'attendance_event'],
  canManagePermissions: ['permission'],
  canViewAllPayroll: ['payroll_run', 'payroll_result'], canViewEvaluations: ['evaluation'],
  payrollAlertEnabled: ['payroll_run'], canViewAllBranches: ['branch'], canViewAllBranchFinance: ['journal_entry'],
  canManageWarehouse: ['warehouse', 'stock_location'], canViewWarehouse: ['warehouse', 'stock_location'],
  receiveStockAlerts: ['stock_balance', 'stock_movement'], canManageSettings: ['company_setting'],
  canManageEmployeeId: ['employee'],
  canUnlockLicenseSeat: ['license'], canManageLicenseSeats: ['license'],
  canEditRankPermissions: ['permission'], canUnlockMonthClose: ['period_close'],
};
const writeKeys = new Set<keyof UserPermissions>([
  'canApproveOrders', 'canWriteFinance', 'canWriteSales', 'canWritePurchase', 'canWriteLogistics',
  'canWriteProduction', 'canWriteHR', 'canManagePermissions', 'canManageWarehouse', 'canManageSettings',
  'canManageEmployeeId', 'canUnlockLicenseSeat', 'canManageLicenseSeats', 'canUnlockMonthClose',
]);
const wideKeys = new Set<keyof UserPermissions>(['canViewAllBranches', 'canViewAllBranchFinance', 'canViewAllPayroll']);

export function hasProfileGrant(grants: ProfilePermission[], action: string, resource: string): boolean {
  return grants.some(grant => (grant.resource === '*' || grant.resource === resource) &&
    grantActionCovers(grant.action, action));
}

export function summarizeGrants(
  grants: ProfilePermission[],
  companyWideGrants: ProfilePermission[] = grants,
): UserPermissions {
  const result: UserPermissions = {};
  for (const key of Object.keys(resources) as (keyof typeof resources)[]) {
    const targetGrants = wideKeys.has(key) ? companyWideGrants.filter(grant => grant.scope === 'COMPANY') : grants;
    const actions = key === 'canApproveOrders' ? ['approve']
      : key === 'canManagePermissions' || key === 'canEditRankPermissions' ? ['admin']
      : writeKeys.has(key) ? ['update'] : ['read'];
    result[key] = resources[key].some(resource => actions.some(action => hasProfileGrant(targetGrants, action, resource)));
  }
  return result;
}

export function summarizePermissions(profile: CompanyProfile): UserPermissions {
  const result = summarizeGrants(profile.permissions);
  result.allowedBranches = profile.companyWide ? null : profile.branches.map(branch => branch.name);
  return result;
}

export function isCompanyMaster(profile: CompanyProfile): boolean {
  return profile.permissions.some(grant => grant.scope === 'COMPANY' && grant.action === '*' && grant.resource === '*');
}

export function profileNeedsMfa(profile: CompanyProfile): boolean {
  const permissions = summarizePermissions(profile);
  return isCompanyMaster(profile) || (profile.grade?.rank ?? 0) >= 80 ||
    ['canViewHR', 'canViewAllPayroll', 'canViewEvaluations', 'canViewFinance', 'canManageSettings', 'canManageEmployeeId']
      .some(key => permissions[key as keyof UserPermissions] === true);
}
