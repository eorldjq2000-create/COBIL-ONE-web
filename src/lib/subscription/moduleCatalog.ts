export type ModuleId = 'core' | 'scm' | 'production' | 'sales' | 'finance' | 'hr' | 'approval' | 'qms';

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
}

export const MODULE_CATALOG: readonly CatalogModule[] = [
  {
    id: 'core',
    nameKey: 'mod.core',
    name: '기본 (창고·재고·거래처·캘린더·사내톡)',
    descKey: 'mod.core.desc',
    desc: '창고, 재고 입출고, 거래처, 사내 캘린더, 사내톡',
    price: 10000,
    priceKey: 'priceCore',
    discountKey: 'discountCore',
    sellable: true,
  },
  {
    id: 'scm',
    nameKey: 'mod.scm',
    name: '스마트 SCM & 물류',
    descKey: 'mod.scm.desc',
    desc: 'B2B 숏츠형 물류 뷰어, 수불 관리, 타임라인',
    price: 20000,
    priceKey: 'priceScm',
    discountKey: 'discountScm',
    sellable: false,
  },
  {
    id: 'production',
    nameKey: 'mod.production',
    name: 'MES 생산 & 다단계 BOM',
    descKey: 'mod.production.desc',
    desc: 'BOM 등록, 백플러시 자동 역산',
    price: 25000,
    priceKey: 'priceProduction',
    discountKey: 'discountProduction',
    sellable: true,
  },
  {
    id: 'sales',
    nameKey: 'mod.sales',
    name: '영업 & 구매 사이클',
    descKey: 'mod.sales.desc',
    desc: '견적-주문-출하 연계, 단가표, 포털',
    price: 20000,
    priceKey: 'priceSales',
    discountKey: 'discountSales',
    sellable: true,
  },
  {
    id: 'finance',
    nameKey: 'mod.finance',
    name: '스마트 회계 & 세무',
    descKey: 'mod.finance.desc',
    desc: '자동 전표, 통장 스크래핑, 세금계산서',
    price: 30000,
    priceKey: 'priceFinance',
    discountKey: 'discountFinance',
    sellable: true,
  },
  {
    id: 'hr',
    nameKey: 'mod.hr',
    name: '인사 & 급여',
    descKey: 'mod.hr.desc',
    desc: '스마트 근태, 각종 수당 계산, 급여 명세서',
    price: 20000,
    priceKey: 'priceHr',
    discountKey: 'discountHr',
    sellable: true,
  },
  {
    id: 'approval',
    nameKey: 'mod.approval',
    name: '전자결재 & 통제',
    descKey: 'mod.approval.desc',
    desc: '결재 문서 빌더, 전표 자동 반영',
    price: 15000,
    priceKey: 'priceApproval',
    discountKey: 'discountApproval',
    sellable: true,
  },
  {
    id: 'qms',
    nameKey: 'mod.qms',
    name: '품질 관리 (QMS)',
    descKey: 'mod.qms.desc',
    desc: '품질 관리 (QMS)',
    price: 25000,
    priceKey: 'priceQms',
    discountKey: 'discountQms',
    sellable: false,
  },
] as const;

export const MODULE_IDS: readonly ModuleId[] = [
  'core',
  'scm',
  'production',
  'sales',
  'finance',
  'hr',
  'approval',
  'qms',
] as const;

export function getCatalogModule(id: string): CatalogModule | undefined {
  return MODULE_CATALOG.find((m) => m.id === id);
}

export const REQUIRED_MODULE_IDS: readonly ModuleId[] = ['core'];

export function isRequiredModule(id: string): boolean {
  return (REQUIRED_MODULE_IDS as readonly string[]).includes(id);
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
  activeModules?: Record<string, { status?: string } | undefined>
): boolean {
  const mod = getCatalogModule(id);
  if (!mod) return false;
  if (mod.sellable) return true;
  const state = activeModules?.[id];
  return state?.status === 'ACTIVE' || state?.status === 'TRIAL';
}
