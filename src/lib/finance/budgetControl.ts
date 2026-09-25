import { findAccount, ACCOUNT_CHART } from '@/lib/finance/accountChart';

export const BUDGET_NOTIFY_PCT = 80;
export const BUDGET_WARN_PCT = 100;
export const DEFAULT_CONTROLLED_ACCOUNTS = ['811', '812', '813', '814', '815', '820', '822', '826', '830', '831', '833', '848'];
export const DEFAULT_BUDGET_POLICY = {
  controlled_accounts: DEFAULT_CONTROLLED_ACCOUNTS,
  quick_expense: { single_max: 50000, monthly_max: 300000 },
};

export type BudgetLevel = 'NONE' | 'NOTIFY' | 'WARN' | 'BLOCK';
export interface BudgetPolicy { controlled_accounts: string[]; quick_expense: { single_max: number; monthly_max: number }; }
export interface RawJournal {
  id?: string; date: string; status?: string | null; department_id?: string | null; branch?: string | null;
  post_review?: 'PENDING' | 'DONE' | null; description?: string | null; source?: string | null;
  lines?: Array<{ account_code: string | number; debit: number; credit: number }>; receipt_url?: string | null; created_by?: string | null;
}
export interface BudgetDoc {
  id: string; year: string; dept_id?: string | null; department?: string | null; branch?: string | null;
  total_allocated: number; block_from_pct?: number | null; superseded_by?: string | null;
  account_limits?: Record<string, { amount: number; period: 'MONTH' | 'YEAR'; block_from_pct?: number | null }>;
}

export const isJournalCountable = (st?: string | null) => !st || st === 'POSTED' || st === 'APPROVED';
export const isJournalPending = (st?: string | null) => st === 'DRAFT';
export const calcRate = (act: number, tot: number) => (tot > 0 ? Math.floor((act * 1000) / tot) / 10 : null);

export function get8xxNetLines(lines?: Array<{ account_code: string | number; debit: number; credit: number }>): Array<{ code: string; net: number }> {
  if (!lines || !Array.isArray(lines)) return [];
  return lines.filter(l => {
    const c = String(l.account_code ?? '');
    return c.startsWith('8') && findAccount(c)?.category === '비용';
  }).map(l => ({ code: String(l.account_code ?? ''), net: (Number(l.debit) || 0) - (Number(l.credit) || 0) }));
}

export function levelOf(pct: number, blockFromPct?: number | null): BudgetLevel {
  if (blockFromPct != null && pct >= blockFromPct) return 'BLOCK';
  if (pct >= BUDGET_WARN_PCT) return 'WARN';
  if (pct >= BUDGET_NOTIFY_PCT) return 'NOTIFY';
  return 'NONE';
}
const WEIGHT: Record<BudgetLevel, number> = { BLOCK: 4, WARN: 3, NOTIFY: 2, NONE: 1 };

export function resolveDepartment({
  deptIds, requested, isFinanceWriter, kind, allDeptIds,
}: {
  deptIds: string[]; requested?: string | null; isFinanceWriter: boolean;
  kind: 'REQUEST' | 'QUICK' | 'CARD' | 'FINANCE'; allDeptIds?: Set<string>;
}): string | null {
  if (requested) {
    if (isFinanceWriter) {
      if (requested === 'COMMON' || (allDeptIds && allDeptIds.has(requested))) return requested;
      const err = new Error('부서를 찾을 수 없습니다');
      Object.assign(err, { statusCode: 404, code: 'DEPT_NOT_FOUND' });
      throw err;
    }
    if (requested !== 'COMMON' && deptIds.includes(requested)) return requested;
    const err = new Error('소속 부서만 선택할 수 있습니다');
    Object.assign(err, { statusCode: 403, code: 'DEPARTMENT_NOT_ALLOWED' });
    throw err;
  }
  if (kind === 'FINANCE') return null;
  if (deptIds.length === 1) return deptIds[0];
  if (deptIds.length === 0) return null;
  if (kind === 'REQUEST' || kind === 'QUICK') {
    const err = new Error('부서를 선택해 주세요');
    Object.assign(err, { statusCode: 400, code: 'DEPARTMENT_REQUIRED' });
    throw err;
  }
  return null;
}

export function evaluateRequest({
  line, policy, deptJournals, accountCode, date, amount,
}: {
  line?: BudgetDoc | null; policy: BudgetPolicy; deptJournals: RawJournal[];
  accountCode: string; date: string; amount: number;
}): { level: BudgetLevel; scope: 'DEPARTMENT' | 'ACCOUNT' | null; line_id: string | null; projected_pct: number | null } {
  if (!line) return { level: 'NONE', scope: null, line_id: null, projected_pct: null };
  const ctrlSet = new Set(policy.controlled_accounts);
  if (!ctrlSet.has(accountCode)) return { level: 'NONE', scope: null, line_id: line.id, projected_pct: null };

  let actualDept = 0, acctMonth = 0, acctYear = 0;
  const ym = date.slice(0, 7);
  for (const j of deptJournals) {
    if (!isJournalCountable(j.status)) continue;
    for (const { code, net } of get8xxNetLines(j.lines)) {
      if (ctrlSet.has(code)) actualDept += net;
      if (code === accountCode) { acctYear += net; if (j.date.slice(0, 7) === ym) acctMonth += net; }
    }
  }
  const deptPct = line.total_allocated > 0 ? ((actualDept + amount) / line.total_allocated) * 100 : 0;
  const deptLvl = line.total_allocated > 0 ? levelOf(deptPct, line.block_from_pct) : 'NONE';

  let acctLvl: BudgetLevel = 'NONE', acctPct = 0;
  const lim = line.account_limits?.[accountCode];
  if (lim && lim.amount > 0) {
    const used = (lim.period === 'MONTH' ? acctMonth : acctYear) + amount;
    acctPct = (used / lim.amount) * 100;
    acctLvl = levelOf(acctPct, lim.block_from_pct);
  }

  if (WEIGHT[acctLvl] > WEIGHT[deptLvl]) {
    return { level: acctLvl, scope: 'ACCOUNT', line_id: line.id, projected_pct: Math.floor(acctPct * 10) / 10 };
  }
  return { level: deptLvl, scope: deptLvl !== 'NONE' ? 'DEPARTMENT' : null, line_id: line.id,
    projected_pct: line.total_allocated > 0 ? Math.floor(deptPct * 10) / 10 : null };
}

export function summarizeBudgets({
  year, month, scope, canWrite, policy, lines, journals, departments, branch,
}: {
  year: string; month: string; scope: 'ALL' | 'BRANCH' | 'DEPTS'; canWrite: boolean;
  policy: BudgetPolicy; lines: BudgetDoc[]; journals: RawJournal[];
  departments: Array<{ id: string; dept_name?: string; name?: string; branch?: string | null }>;
  branch?: string | null;
}) {
  const ctrlSet = new Set(policy.controlled_accounts), deptMap = new Map(departments.map(d => [d.id, d.dept_name || d.name || d.id]));
  const lineByDept = new Map<string, BudgetDoc>();
  lines.forEach(l => { if (l.dept_id) lineByDept.set(l.dept_id, l); });
  const lineStats = new Map<string, { actual: number; pending: number; accts: Map<string, { act: number; pend: number; month: number }> }>();
  lines.forEach(l => lineStats.set(l.id, { actual: 0, pending: 0, accts: new Map() }));

  const byReason = { NO_DEPARTMENT: 0, UNKNOWN_DEPARTMENT: 0, NO_BUDGET_FOR_YEAR: 0 };
  let unassignedAmount = 0, unassignedCount = 0, postReviewCount = 0;
  const byDept = new Map<string, { dept_id: string; department: string; amount: number }>();
  const targetBranch = branch ? branch.trim().toLowerCase() : null;

  for (const j of journals) {
    const isAct = isJournalCountable(j.status), isPend = isJournalPending(j.status);
    const dId = j.department_id ?? null, targetLine = dId ? lineByDept.get(dId) : undefined, jb = (j.branch || '').trim().toLowerCase();

    if (j.post_review === 'PENDING') {
      if (scope === 'BRANCH' && targetBranch) { if (targetLine || jb === targetBranch) postReviewCount++; }
      else postReviewCount++;
    }
    if (!isAct && !isPend) continue;
    const netLines = get8xxNetLines(j.lines);

    if (targetLine) {
      const stats = lineStats.get(targetLine.id)!;
      for (const { code, net } of netLines) {
        if (ctrlSet.has(code)) { if (isAct) stats.actual += net; else stats.pending += net; }
        const a = stats.accts.get(code) || { act: 0, pend: 0, month: 0 };
        if (isAct) { a.act += net; if (j.date.slice(0, 7) === month) a.month += net; } else a.pend += net;
        stats.accts.set(code, a);
      }
    } else if (isAct) {
      if (scope === 'BRANCH' && targetBranch) {
        if (jb !== targetBranch) continue;
        const targetDept = dId ? departments.find(d => d.id === dId) : null;
        if (targetDept?.branch && targetDept.branch.trim().toLowerCase() !== targetBranch) continue;
      }
      const ctrlNet = netLines.filter(n => ctrlSet.has(n.code)).reduce((s, n) => s + n.net, 0);
      if (ctrlNet !== 0) {
        unassignedAmount += ctrlNet; unassignedCount++;
        const reason: keyof typeof byReason = !dId ? 'NO_DEPARTMENT' : (dId !== 'COMMON' && !deptMap.has(dId) ? 'UNKNOWN_DEPARTMENT' : 'NO_BUDGET_FOR_YEAR');
        byReason[reason]++;
        if (dId) {
          const entry = byDept.get(dId) || { dept_id: dId, department: deptMap.get(dId) || dId, amount: 0 };
          entry.amount += ctrlNet; byDept.set(dId, entry);
        }
      }
    }
  }

  const all8xx = ACCOUNT_CHART.filter(a => a.category === '비용' && a.code.startsWith('8'));
  const resLines = lines.map(l => {
    const stats = lineStats.get(l.id) || { actual: 0, pending: 0, accts: new Map() };
    const rate = calcRate(stats.actual, l.total_allocated);
    const accts = all8xx.map(a => {
      const s = stats.accts.get(a.code) || { act: 0, pend: 0, month: 0 }, lim = l.account_limits?.[a.code];
      const used = lim ? (lim.period === 'MONTH' ? s.month : s.act) : 0, aRate = lim ? calcRate(used, lim.amount) : null;
      return {
        code: a.code, name: a.name, controlled: ctrlSet.has(a.code), actual: s.act, pending: s.pend,
        limit: lim ? { amount: lim.amount, period: lim.period, block_from_pct: lim.block_from_pct ?? null, used, rate: aRate, level: levelOf(aRate ?? 0, lim.block_from_pct), inactive: !ctrlSet.has(a.code) } : null,
      };
    });
    return {
      id: l.id, dept_id: l.dept_id ?? null, department: l.department || (l.dept_id ? deptMap.get(l.dept_id) : '전사 공통') || l.id,
      branch: l.branch ?? null, legacy: !l.dept_id, total_allocated: l.total_allocated, block_from_pct: l.block_from_pct ?? null,
      actual: stats.actual, pending: stats.pending, rate, level: levelOf(rate ?? 0, l.block_from_pct), accounts: accts,
    };
  });

  const totAlloc = resLines.reduce((s, l) => s + l.total_allocated, 0), totAct = resLines.reduce((s, l) => s + l.actual, 0);
  const isFinance = scope === 'ALL' || scope === 'BRANCH' || canWrite;

  return {
    year, month, scope, can_write: canWrite, controlled_accounts: policy.controlled_accounts, lines: resLines,
    unassigned: isFinance ? { amount: unassignedAmount, count: unassignedCount, by_reason: byReason, by_department: Array.from(byDept.values()) } : null,
    post_review_count: isFinance ? postReviewCount : null,
    totals: { total_allocated: totAlloc, actual: totAct, pending: resLines.reduce((s, l) => s + l.pending, 0), rate: calcRate(totAct, totAlloc) },
  };
}
