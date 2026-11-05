import { generateRandomPassword, generateRandomTotpSecret } from './demoCredentials';

export const DETERMINISTIC_TOTP_SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
export const SEED_DEFAULT_PASSWORD = 'Password123!@#';

export interface BuildSeedOptions {
  companyCode?: string;
  isDemoMode?: boolean;
}

export function buildSeed(options?: BuildSeedOptions) {
  const companyCode = options?.companyCode || 'E2E-HQ';
  const isDemo = Boolean(options?.isDemoMode ?? companyCode.startsWith('DEMO-'));
  const prefix = isDemo ? `${companyCode}-` : 'e2e-';

  const company = {
    company_code: companyCode,
    company_name: isDemo ? `데모 컴퍼니 (${companyCode})` : 'E2E 본사 (주)',
    subscriptionStatus: isDemo ? 'TRIAL' : 'ACTIVE',
    isDemoMode: isDemo,
    planType: 'ENTERPRISE',
    maxStaff: 50,
    modules: ['sales', 'purchasing', 'inventory', 'production', 'accounting', 'hr', 'trade', 'edi', 'service'],
    activeModules: {
      core: { status: isDemo ? 'TRIAL' : 'ACTIVE', hasConfirmedUsage: true },
      scm: { status: isDemo ? 'TRIAL' : 'ACTIVE', hasConfirmedUsage: true },
      production: { status: isDemo ? 'TRIAL' : 'ACTIVE', hasConfirmedUsage: true },
      sales: { status: isDemo ? 'TRIAL' : 'ACTIVE', hasConfirmedUsage: true },
      finance: { status: isDemo ? 'TRIAL' : 'ACTIVE', hasConfirmedUsage: true },
      hr: { status: isDemo ? 'TRIAL' : 'ACTIVE', hasConfirmedUsage: true },
      approval: { status: isDemo ? 'TRIAL' : 'ACTIVE', hasConfirmedUsage: true },
      qms: { status: isDemo ? 'TRIAL' : 'ACTIVE', hasConfirmedUsage: true },
      addon_hometax: { status: isDemo ? 'TRIAL' : 'ACTIVE', hasConfirmedUsage: true },
      addon_bank: { status: isDemo ? 'TRIAL' : 'ACTIVE', hasConfirmedUsage: true },
    },
    status: 'ACTIVE',
    created_at: '2026-10-15T01:00:00.000Z',
    master_uid: `${prefix}user-master`,
    master_email: isDemo ? `demo+${companyCode}-master@cobil.kr` : 'master@e2e.cobil.kr',
    ...(isDemo ? { demo_expires_at: Date.now() + 14 * 86400000, trial_ends_at: Date.now() + 14 * 86400000 } : {}),
  };

  const branches = [
    { branch_code: 'BR1', branch_name: '제1지점', company_code: companyCode, is_active: true },
  ];

  const roles = [
    { key: 'master', name: '대표이사', role: 'master', level: 5, email: isDemo ? `demo+${companyCode}-master@cobil.kr` : 'master@e2e.cobil.kr' },
    { key: 'admin', name: '시스템관리자', role: 'admin', level: 4, email: isDemo ? `demo+${companyCode}-admin@cobil.kr` : 'admin@e2e.cobil.kr' },
    { key: 'staff-sales', name: '영업담당', role: 'staff', level: 2, email: isDemo ? `demo+${companyCode}-sales@cobil.kr` : 'sales@e2e.cobil.kr', moduleAccess: ['sales', 'inventory'] },
    { key: 'staff-warehouse', name: '창고담당', role: 'staff', level: 2, email: isDemo ? `demo+${companyCode}-warehouse@cobil.kr` : 'warehouse@e2e.cobil.kr', moduleAccess: ['inventory', 'purchasing'] },
    { key: 'branch-staff', name: '지점직원', role: 'staff', level: 2, email: isDemo ? `demo+${companyCode}-branch@cobil.kr` : 'branch@e2e.cobil.kr', branch_code: 'BR1' },
    { key: 'portal-user', name: '협력사사용자', role: 'portal', level: 1, email: isDemo ? `demo+${companyCode}-portal@cobil.kr` : 'portal@e2e.cobil.kr' },
  ];

  const users = roles.map((r) => ({
    uid: `${prefix}user-${r.key}`,
    email: r.email,
    user_name: r.name,
    role: r.role,
    role_level: r.level,
    company_code: companyCode,
    company_name: company.company_name,
    mfa_enabled: true,
    mfa_secret: isDemo ? generateRandomTotpSecret() : DETERMINISTIC_TOTP_SECRET,
    password: isDemo ? generateRandomPassword() : SEED_DEFAULT_PASSWORD,
    status: 'ACTIVE',
    ...(r.branch_code ? { branch_code: r.branch_code } : {}),
    ...(r.moduleAccess ? { moduleAccess: r.moduleAccess } : {}),
  }));

  const warehouses = [
    { list_id: 'WH-MAIN', list_name: '본사 메인창고', warehouse_code: 'WH-MAIN', is_active: true, company_code: companyCode },
    { list_id: 'WH-BR1', list_name: '제1지점 창고', warehouse_code: 'WH-BR1', branch_code: 'BR1', is_active: true, company_code: companyCode },
  ];

  const items = Array.from({ length: 30 }, (_, i) => {
    const isLot = i < 5;
    const num = String(i + 1).padStart(3, '0');
    return {
      item_id: `ITEM-${num}`,
      sku_code: `SKU-${num}`,
      item_name: isLot ? `[LOT] 핵심 소재 ${i + 1}` : `표준 부품 ${i + 1}`,
      quantity: isLot ? 150 : 300,
      unit: 'EA',
      safety_stock: 50,
      is_lot_managed: isLot,
      has_lot: isLot,
      ...(isLot ? { lot_number: `LOT-202610-${num}` } : {}),
      company_code: companyCode,
    };
  });

  const partners = Array.from({ length: 10 }, (_, i) => ({
    id: `PARTNER-${String(i + 1).padStart(3, '0')}`,
    client_name: `협력 고객사 ${i + 1}호`,
    type: 'CUSTOMER',
    business_number: `100-80-${String(10000 + i)}`,
    contact: `010-1111-${String(1000 + i)}`,
    email: `partner${i + 1}@example.com`,
    company_code: companyCode,
  }));

  const suppliers = Array.from({ length: 5 }, (_, i) => ({
    id: `SUPPLIER-${String(i + 1).padStart(3, '0')}`,
    client_name: `원자재 공급사 ${i + 1}호`,
    type: 'SUPPLIER',
    business_number: `200-80-${String(20000 + i)}`,
    contact: `010-2222-${String(2000 + i)}`,
    email: `supplier${i + 1}@example.com`,
    company_code: companyCode,
  }));

  const boms = [
    {
      id: 'BOM-001',
      bom_code: 'BOM-001',
      item_id: 'ITEM-020',
      name: '표준 완제품 A BOM',
      items: [{ item_id: 'ITEM-001', qty: 2 }, { item_id: 'ITEM-006', qty: 5 }],
      company_code: companyCode,
    },
    {
      id: 'BOM-002',
      bom_code: 'BOM-002',
      item_id: 'ITEM-021',
      name: '표준 완제품 B BOM',
      items: [{ item_id: 'ITEM-002', qty: 1 }, { item_id: 'ITEM-007', qty: 3 }],
      company_code: companyCode,
    },
  ];

  const routings = [
    {
      id: 'ROUTING-001',
      routing_code: 'RT-001',
      name: '표준 가공/조립 라우팅',
      bom_code: 'BOM-001',
      steps: [
        { seq: 1, name: '절삭/가공', standard_time_min: 30 },
        { seq: 2, name: '조립', standard_time_min: 45 },
        { seq: 3, name: '최종 검사', standard_time_min: 15 },
      ],
      company_code: companyCode,
    },
  ];

  const accounts = [
    { code: '101', name: '현금', type: 'ASSET' },
    { code: '103', name: '보통예금', type: 'ASSET' },
    { code: '108', name: '외상매출금', type: 'ASSET' },
    { code: '146', name: '상품', type: 'ASSET' },
    { code: '251', name: '외상매입금', type: 'LIABILITY' },
    { code: '253', name: '미지급금', type: 'LIABILITY' },
    { code: '254', name: '예수금', type: 'LIABILITY' },
    { code: '331', name: '자본금', type: 'EQUITY' },
    { code: '401', name: '상품매출', type: 'REVENUE' },
    { code: '801', name: '급여', type: 'EXPENSE' },
    { code: '811', name: '복리후생비', type: 'EXPENSE' },
  ].map((acc) => ({ ...acc, company_code: companyCode, active: true }));

  const employees = roles.map((r, i) => ({
    id: `EMP-${String(i + 1).padStart(3, '0')}`,
    employee_number: `EMP-${String(i + 1).padStart(3, '0')}`,
    name: r.name,
    email: r.email,
    role: r.role,
    department: r.key.includes('sales') ? '영업팀' : r.key.includes('warehouse') ? '물류팀' : '기획관리팀',
    position: r.level >= 4 ? '임원' : '담당',
    hire_date: '2026-01-01',
    status: 'ACTIVE',
    company_code: companyCode,
  }));

  const leavePolicy = {
    mode: 'FISCAL_JAN1',
    annual_base_days: 15,
    updated_at: '2026-10-15T01:00:00.000Z',
    company_code: companyCode,
  };

  const approvalLine = {
    default_line: [`${prefix}user-master`, `${prefix}user-admin`],
    use_parallel: false,
    updated_at: '2026-10-15T01:00:00.000Z',
    company_code: companyCode,
  };

  return {
    company, branches, users, warehouses, items, partners, suppliers,
    boms, routings, accounts, employees, leavePolicy, approvalLine,
  };
}
