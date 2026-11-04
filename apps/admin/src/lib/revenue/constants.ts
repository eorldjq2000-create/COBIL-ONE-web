export const REVENUE_MODULE_IDS = [
  'core',
  'scm',
  'production',
  'sales',
  'finance',
  'hr',
  'approval',
  'qms',
] as const;

export type RevenueModuleId = (typeof REVENUE_MODULE_IDS)[number];

export const DEFAULT_MODULE_PRICES: Record<string, number> = {
  priceCore: 50000,
  priceScm: 30000,
  priceFinance: 30000,
  priceSales: 20000,
  priceProduction: 40000,
  priceHr: 20000,
  priceApproval: 20000,
  priceQms: 30000,
  seatPriceDefault: 10000,
};

export const MODULE_NAMES_KO: Record<string, string> = {
  core: '코어(기본)',
  scm: '공급망(SCM)',
  production: '생산관리',
  sales: '영업관리',
  finance: '회계·재무',
  hr: '인사·급여',
  approval: '전자결재',
  qms: '품질관리(QMS)',
};
