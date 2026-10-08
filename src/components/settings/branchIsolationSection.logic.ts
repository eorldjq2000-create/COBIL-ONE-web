export interface CompanyWideStaffMember {
  uid: string;
  name: string;
  rank?: string;
  reasons: ('HQ' | 'ROLE' | 'RANK' | 'ALL_BRANCHES' | 'EXTRA_BRANCHES')[];
}

export interface Checklist {
  residual: {
    total: number;
    byCollection: Record<string, number>;
  };
  companyWideStaff: CompanyWideStaffMember[];
  orphan: {
    staff: number;
    branchNames: number;
  };
  hqListVersion: string;
  ready: boolean;
}

export interface ChecklistRow {
  key: 'residual' | 'orphan' | 'company_wide_staff';
  ok: boolean;
  count: number;
}

export interface ResidualItem {
  name: string;
  count: number;
}

export interface ChecklistRowsResult extends Array<ChecklistRow> {
  rows: ChecklistRow[];
  topResiduals: ResidualItem[];
}

/**
 * 점검표 결과에서 3행(잔여, 고아, 전사 조회자) 정보 및 잔여 상위 3종을 도출한다.
 */
export function checklistRows(
  checklist?: Checklist | null
): ChecklistRowsResult {
  const residualTotal = checklist?.residual?.total ?? 0;
  const orphanSum =
    (checklist?.orphan?.staff ?? 0) + (checklist?.orphan?.branchNames ?? 0);
  const staffCount = checklist?.companyWideStaff?.length ?? 0;

  const rows: ChecklistRow[] = [
    {
      key: 'residual',
      ok: residualTotal === 0,
      count: residualTotal,
    },
    {
      key: 'orphan',
      ok: orphanSum === 0,
      count: orphanSum,
    },
    {
      key: 'company_wide_staff',
      ok: true,
      count: staffCount,
    },
  ];

  const entries = Object.entries(checklist?.residual?.byCollection || {});
  const topResiduals: ResidualItem[] = entries
    .map(([name, count]) => ({ name, count: Number(count) || 0 }))
    .filter((item) => item.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);

  const result = [...rows] as ChecklistRowsResult;
  result.rows = rows;
  result.topResiduals = topResiduals;

  return result;
}

/**
 * 켜기 버튼 활성화 여부 판정: ready && confirmed
 */
export function canEnable(
  checklist: { ready?: boolean } | null | undefined,
  confirmed: boolean
): boolean {
  return Boolean(checklist?.ready && confirmed);
}

/**
 * 전사 조회 사유 코드별 라벨 키 반환
 */
export function reasonLabelKey(
  reason: 'HQ' | 'ROLE' | 'RANK' | 'ALL_BRANCHES' | 'EXTRA_BRANCHES' | string
): string {
  switch (reason) {
    case 'HQ':
      return '본사 소속';
    case 'ROLE':
      return '관리자';
    case 'RANK':
      return '이사 이상';
    case 'ALL_BRANCHES':
      return '전 지점 권한';
    case 'EXTRA_BRANCHES':
      return '추가 열람 지점';
    default:
      return reason;
  }
}

export function formatCount(n: number): string {
  return new Intl.NumberFormat('ko-KR').format(n);
}
