import { describe, expect, it } from 'vitest';
import { planGrants, moduleResourceTypes } from './permissionPlan';

describe('permissionPlan', () => {
  it('아무 키도 안 켜면 부여할 권한이 없다', () => {
    expect(planGrants({})).toHaveLength(0);
  });

  it('영업 조회는 영업 모듈 읽기·기준정보 읽기·기본 묶음을 준다', () => {
    const keys = new Set(planGrants({ canViewSales: true }).map((g) => `${g.action}|${g.resource_type}`));
    expect(keys.has('read|sales_quotation')).toBe(true);
    expect(keys.has('read|sales_order')).toBe(true);
    expect(keys.has('read|ocr_extraction_log')).toBe(true);
    expect(keys.has('read|item')).toBe(true);
    expect(keys.has('read|org_unit')).toBe(true);
    expect(keys.has('read|notification_inbox')).toBe(true);
    expect(keys.has('create|file_object')).toBe(true);
    expect(keys.has('approve|approval_instance')).toBe(true);
    expect(keys.has('manage|sales_order')).toBe(false);
    expect(keys.has('read|payroll_run')).toBe(false);
    expect(keys.has('read|journal_entry')).toBe(false);
  });

  it('인사 조회는 급여·평가를 빼고 준다', () => {
    const keys = new Set(planGrants({ canViewHR: true }).map((g) => `${g.action}|${g.resource_type}`));
    expect(keys.has('read|employee')).toBe(true);
    expect(keys.has('read|attendance_day')).toBe(true);
    expect(keys.has('read|leave_request')).toBe(true);
    expect(keys.has('read|payroll_result')).toBe(false);
    expect(keys.has('read|payroll_run')).toBe(false);
    expect(keys.has('read|year_end_settlement')).toBe(false);
    expect(keys.has('read|evaluation')).toBe(false);
    expect(keys.has('read|evaluation_cycle')).toBe(false);
    expect(keys.has('manage|employee')).toBe(false);
  });

  it('인사 쓰기와 전사 급여를 같이 켜면 급여 관리·승인을 준다', () => {
    const keys = new Set(
      planGrants({ canWriteHR: true, canViewAllPayroll: true }).map((g) => `${g.action}|${g.resource_type}`)
    );
    expect(keys.has('manage|payroll_result')).toBe(true);
    expect(keys.has('approve|payroll_run')).toBe(true);
    expect(keys.has('manage|org_unit')).toBe(true);
    expect(keys.has('approve|attendance_day')).toBe(true);

    const hrOnly = new Set(planGrants({ canWriteHR: true }).map((g) => `${g.action}|${g.resource_type}`));
    expect(hrOnly.has('manage|payroll_result')).toBe(false);
  });

  it('회계 쓰기는 재개·예산 스냅샷 승인을 포함한다', () => {
    const keys = new Set(planGrants({ canWriteFinance: true }).map((g) => `${g.action}|${g.resource_type}`));
    expect(keys.has('reopen|accounting_period')).toBe(true);
    expect(keys.has('approve|budget_snapshot')).toBe(true);
    expect(keys.has('manage|journal_entry')).toBe(true);
    expect(keys.has('approve|journal_entry')).toBe(true);
    expect(keys.has('manage|exchange_rate')).toBe(true);
  });

  it('창고 관리는 실사 확정·상신과 품목 관리를 주지만 부서 관리는 주지 않는다', () => {
    const keys = new Set(planGrants({ canManageWarehouse: true }).map((g) => `${g.action}|${g.resource_type}`));
    expect(keys.has('approve|inventory_count')).toBe(true);
    expect(keys.has('submit|inventory_count')).toBe(true);
    expect(keys.has('manage|item')).toBe(true);
    expect(keys.has('manage|stock_receipt')).toBe(true);
    expect(keys.has('manage|org_unit')).toBe(false);
  });

  it('구매 쓰기는 구매 모듈 관리와 발주 상신을 준다', () => {
    const keys = new Set(planGrants({ canWritePurchase: true }).map((g) => `${g.action}|${g.resource_type}`));
    expect(keys.has('manage|goods_receipt')).toBe(true);
    expect(keys.has('manage|purchase_order')).toBe(true);
    expect(keys.has('submit|purchase_order')).toBe(true);
  });

  it('모듈 자원 목록은 비어 있지 않고 undefined 가 없다', () => {
    const mods = ['I', 'S', 'P', 'L', 'T', 'N', 'Q', 'F', 'H', 'A'] as const;
    for (const id of mods) {
      const list = moduleResourceTypes(id);
      expect(list.length).toBeGreaterThan(0);
      for (const item of list) {
        expect(typeof item).toBe('string');
      }
    }
    const sales = moduleResourceTypes('S');
    expect(sales).toContain('sales_quotation');
    expect(sales).toContain('ocr_extraction_log');
  });

  it('모든 키를 켜도 와일드카드·위임 권한은 만들지 않는다', () => {
    const allTrue = {
      canViewSales: true,
      canWriteSales: true,
      canViewPurchase: true,
      canWritePurchase: true,
      canWriteLogistics: true,
      canViewOrders: true,
      canApproveOrders: true,
      canViewClients: true,
      canViewTransactions: true,
      canViewFinance: true,
      canWriteFinance: true,
      canViewProduction: true,
      canWriteProduction: true,
      canViewLogistics: true,
      canViewHR: true,
      canWriteHR: true,
      canViewAllPayroll: true,
      canViewEvaluations: true,
      canViewApproval: true,
      canViewWarehouse: true,
      canManageWarehouse: true,
      canManageEmployeeId: true,
      payrollAlertEnabled: true,
      receiveStockAlerts: true,
    };
    const grants = planGrants(allTrue);
    for (const g of grants) {
      expect(['*', 'admin', 'grant', 'revoke']).not.toContain(g.action);
      expect(['*', 'membership', 'company_setting']).not.toContain(g.resource_type);
    }
  });
});
