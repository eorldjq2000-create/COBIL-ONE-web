export const QMS_PASS_JUDGMENTS = ['PASS', 'CONDITIONAL_PASS'] as const;
export const QMS_FAIL_JUDGMENTS = ['FAIL'] as const;
export const NCR_CLOSED_STAGE = 'CLOSED';
export const CAPA_CLOSED_STAGE = 'CLOSED';

export interface QmsInspectionItem {
  id?: string;
  judgment?: string | null;
  effective_judgment?: string | null;
  defect_count?: number | null;
  inspection_type?: string | null;
  inspected_at?: string | null;
  created_at?: string | null;
  [key: string]: unknown;
}

export interface QmsNcrItem {
  id?: string;
  stage?: string | null;
  status?: string | null;
  created_at?: string | null;
  [key: string]: unknown;
}

export interface QmsCapaItem {
  id?: string;
  stage?: string | null;
  effectiveness_verified?: boolean | null;
  created_at?: string | null;
  [key: string]: unknown;
}

export interface QmsReportMonthItem {
  month: string;
  total: number;
  fail: number;
  defects: number;
}

export interface QmsReportData {
  inspections: {
    total: number;
    pass: number;
    fail: number;
    passRate: number | null;
    byMonth: QmsReportMonthItem[];
    byType: Record<string, { total: number; fail: number }>;
  };
  ncr: { byStage: Record<string, number>; open: number };
  capa: { byStage: Record<string, number>; open: number; verified: number };
}

export function isValidIsoDateOnly(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export function validateRange(from: string, to: string): { valid: true } | { valid: false; error: string } {
  if (!isValidIsoDateOnly(from) || !isValidIsoDateOnly(to)) {
    return { valid: false, error: '유효한 날짜 형식이 아닙니다 (YYYY-MM-DD).' };
  }
  if (from > to) return { valid: false, error: '시작일은 종료일보다 이전이어야 합니다.' };
  const fromMs = new Date(`${from}T00:00:00Z`).getTime();
  const toMs = new Date(`${to}T00:00:00Z`).getTime();
  const diffDays = Math.round((toMs - fromMs) / (1000 * 60 * 60 * 24));
  if (diffDays > 366) return { valid: false, error: '조회 기간은 최대 366일(1년)입니다.' };
  return { valid: true };
}

export function toKstDateString(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(d);
}

export function generateMonthsList(from: string, to: string): string[] {
  const [fromY, fromM] = from.split('-').slice(0, 2).map(Number);
  const [toY, toM] = to.split('-').slice(0, 2).map(Number);
  const months: string[] = [];
  let curY = fromY;
  let curM = fromM;
  while (curY < toY || (curY === toY && curM <= toM)) {
    months.push(`${curY}-${String(curM).padStart(2, '0')}`);
    curM++;
    if (curM > 12) { curM = 1; curY++; }
  }
  return months;
}

export const isQmsPass = (j: string | null | undefined) => j === 'PASS' || j === 'CONDITIONAL_PASS';
export const isQmsFail = (j: string | null | undefined) => j === 'FAIL';

export function buildQmsReport(
  data: { inspections: QmsInspectionItem[]; ncrs: QmsNcrItem[]; capas: QmsCapaItem[] },
  range: { from: string; to: string }
): QmsReportData {
  const months = generateMonthsList(range.from, range.to);
  const monthMap = new Map<string, QmsReportMonthItem>();
  for (const m of months) monthMap.set(m, { month: m, total: 0, fail: 0, defects: 0 });

  let pass = 0;
  let fail = 0;
  const byType: Record<string, { total: number; fail: number }> = {};

  for (const item of data.inspections) {
    const finalJudgment = item.effective_judgment ?? item.judgment;
    const isPassResult = isQmsPass(finalJudgment);
    const isFailResult = isQmsFail(finalJudgment);
    if (isPassResult) pass++;
    if (isFailResult) fail++;

    const typeKey = (item.inspection_type && String(item.inspection_type).trim()) || 'UNKNOWN';
    if (!byType[typeKey]) byType[typeKey] = { total: 0, fail: 0 };
    byType[typeKey].total++;
    if (isFailResult) byType[typeKey].fail++;

    const dateVal = item.inspected_at || item.created_at;
    if (dateVal) {
      const kstDate = toKstDateString(dateVal);
      const targetMonth = monthMap.get(kstDate.slice(0, 7));
      if (targetMonth) {
        targetMonth.total++;
        if (isFailResult) targetMonth.fail++;
        targetMonth.defects += Number(item.defect_count ?? 0);
      }
    }
  }

  const total = data.inspections.length;
  const passRate = total > 0 ? Math.round((pass / total) * 1000) / 10 : null;

  const ncrByStage: Record<string, number> = {};
  let ncrOpen = 0;
  for (const item of data.ncrs) {
    const stage = String(item.stage || item.status || 'UNDER_REVIEW').trim();
    ncrByStage[stage] = (ncrByStage[stage] || 0) + 1;
    if (stage !== NCR_CLOSED_STAGE) ncrOpen++;
  }

  const capaByStage: Record<string, number> = {};
  let capaOpen = 0;
  let capaVerified = 0;
  for (const item of data.capas) {
    const stage = String(item.stage || 'ISSUED').trim();
    capaByStage[stage] = (capaByStage[stage] || 0) + 1;
    const isVerified = Boolean(item.effectiveness_verified);
    if (isVerified) capaVerified++;
    if (!(stage === CAPA_CLOSED_STAGE && isVerified)) capaOpen++;
  }

  return {
    inspections: { total, pass, fail, passRate, byMonth: Array.from(monthMap.values()), byType },
    ncr: { byStage: ncrByStage, open: ncrOpen },
    capa: { byStage: capaByStage, open: capaOpen, verified: capaVerified },
  };
}
