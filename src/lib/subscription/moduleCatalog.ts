export type BaseModuleId = 'core' | 'scm' | 'production' | 'sales' | 'finance' | 'hr' | 'approval' | 'qms';
export type AddonId = 'addon_hometax' | 'addon_bank';
export type ModuleId = BaseModuleId | AddonId;

export interface CatalogModule {
  id: ModuleId;
  nameKey: string;
  name: string;
  descKey: string;
  desc: string;
  price: number;
  priceKey: string;
  discountKey: string;
  sellable: boolean;
  kind?: 'MODULE' | 'ADDON';
  unit?: 'COMPANY' | 'ACCOUNT';
  targetFeature?: 'HTAX-1' | 'BANK-1';
}

export const MODULE_CATALOG: readonly CatalogModule[] = [
  { id: 'core', nameKey: 'mod.core', name: '기본 (창고·재고·거래처·캘린더·사내톡)', descKey: 'mod.core.desc', desc: '창고, 재고 입출고, 거래처, 사내 캘린더, 사내톡', price: 10000, priceKey: 'priceCore', discountKey: 'discountCore', sellable: true, kind: 'MODULE' },
  { id: 'scm', nameKey: 'mod.scm', name: '스마트 SCM & 물류', descKey: 'mod.scm.desc', desc: 'B2B 숏츠형 물류 뷰어, 수불 관리, 타임라인', price: 20000, priceKey: 'priceScm', discountKey: 'discountScm', sellable: true, kind: 'MODULE' },
  { id: 'production', nameKey: 'mod.production', name: 'MES 생산 & 다단계 BOM', descKey: 'mod.production.desc', desc: 'BOM 등록, 백플러시 자동 역산', price: 25000, priceKey: 'priceProduction', discountKey: 'discountProduction', sellable: true, kind: 'MODULE' },
  { id: 'sales', nameKey: 'mod.sales', name: '영업 & 구매 사이클', descKey: 'mod.sales.desc', desc: '견적-주문-출하 연계, 단가표, 포털', price: 20000, priceKey: 'priceSales', discountKey: 'discountSales', sellable: true, kind: 'MODULE' },
  { id: 'finance', nameKey: 'mod.finance', name: '스마트 회계 & 세무', descKey: 'mod.finance.desc', desc: '자동 전표, 통장 스크래핑, 세금계산서', price: 30000, priceKey: 'priceFinance', discountKey: 'discountFinance', sellable: true, kind: 'MODULE' },
  { id: 'hr', nameKey: 'mod.hr', name: '인사 & 급여', descKey: 'mod.hr.desc', desc: '스마트 근태, 각종 수당 계산, 급여 명세서', price: 20000, priceKey: 'priceHr', discountKey: 'discountHr', sellable: true, kind: 'MODULE' },
  { id: 'approval', nameKey: 'mod.approval', name: '전자결재 & 통제', descKey: 'mod.approval.desc', desc: '결재 문서 빌더, 전표 자동 반영', price: 15000, priceKey: 'priceApproval', discountKey: 'discountApproval', sellable: true, kind: 'MODULE' },
  { id: 'qms', nameKey: 'mod.qms', name: '품질 관리 (QMS)', descKey: 'mod.qms.desc', desc: '품질 관리 (QMS)', price: 25000, priceKey: 'priceQms', discountKey: 'discountQms', sellable: true, kind: 'MODULE' },
] as const;

export const ADDON_CATALOG: readonly CatalogModule[] = [
  {
    id: 'addon_hometax',
    nameKey: 'addon.hometax',
    name: '홈택스 자동수집',
    descKey: 'addon.hometax.desc',
    desc: '홈택스 전자세금계산서·현금영수증 자동수집 (회사당 월 정액)',
    price: 40000,
    priceKey: 'addon_hometax_monthly',
    discountKey: 'discountAddonHometax',
    sellable: false,
    kind: 'ADDON',
    unit: 'COMPANY',
    targetFeature: 'HTAX-1',
  },
  {
    id: 'addon_bank',
    nameKey: 'addon.bank',
    name: '은행 계좌 자동수집',
    descKey: 'addon.bank.desc',
    desc: '은행 계좌 거래내역 자동수집 (계좌당 월 정액)',
    price: 7000,
    priceKey: 'addon_bank_monthly_per_account',
    discountKey: 'discountAddonBank',
    sellable: false,
    kind: 'ADDON',
    unit: 'ACCOUNT',
    targetFeature: 'BANK-1',
  },
] as const;

export const ALL_CATALOG_ITEMS: readonly CatalogModule[] = [...MODULE_CATALOG, ...ADDON_CATALOG];
export const MODULE_IDS: readonly BaseModuleId[] = ['core', 'scm', 'production', 'sales', 'finance', 'hr', 'approval', 'qms'] as const;
export const ADDON_IDS: readonly AddonId[] = ['addon_hometax', 'addon_bank'] as const;

export function isAddonModule(id: string): boolean {
  return (ADDON_IDS as readonly string[]).includes(id as AddonId);
}

export function getCatalogModule(id: string): CatalogModule | undefined {
  return ALL_CATALOG_ITEMS.find((m) => m.id === id);
}

export const REQUIRED_MODULE_IDS: readonly BaseModuleId[] = ['core'];

export function isRequiredModule(id: string): boolean {
  return (REQUIRED_MODULE_IDS as readonly string[]).includes(id as BaseModuleId);
}

/** 필수 모듈이 이번 선택에도 없고 회사에서 ACTIVE/TRIAL 도 아니면 그 id 목록. */
export function missingRequiredModules(
  selected: Record<string, unknown> | null | undefined,
  activeModules?: Record<string, { status?: string } | undefined>
): string[] {
  return REQUIRED_MODULE_IDS.filter((id) => {
    const inSelected = Boolean(selected?.[id]);
    const state = activeModules?.[id];
    const inCompany = state?.status === 'ACTIVE' || state?.status === 'TRIAL';
    return !inSelected && !inCompany;
  });
}

export function isPurchasable(
  id: string,
  activeModules?: Record<string, { status?: string } | undefined>,
  selectedModules?: Record<string, unknown>
): boolean {
  const mod = getCatalogModule(id);
  if (!mod) return false;
  if (mod.kind === 'ADDON') {
    return (
      activeModules?.finance?.status === 'ACTIVE' ||
      activeModules?.finance?.status === 'TRIAL' ||
      Boolean(selectedModules?.finance)
    );
  }
  if (mod.sellable) return true;
  const state = activeModules?.[id];
  return state?.status === 'ACTIVE' || state?.status === 'TRIAL';
}
