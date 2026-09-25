import type { Firestore } from 'firebase-admin/firestore';
import { IsoDateSchema } from '@/validators/budget.schema';
import { resolveDepartment, evaluateRequest, get8xxNetLines, isJournalCountable, type BudgetDoc } from '@/lib/finance/budgetControl';
import { loadPolicy, loadDeptJournals } from '@/services/budget/budgetActuals';
import { getEffectivePermissionBreakdownBatch } from '@/utils/permissions/serverPermissions';
import { NotificationTriggerService } from '@/services/notification-trigger.service';
import { toKstDateString } from '@/lib/kst';
import { normalizeUsageDate } from '@/lib/finance/usageDate';
import { findAccount } from '@/lib/finance/accountChart';

function sanitizeExpenseAccountCode(raw: unknown): string {
  if (raw) {
    const acc = findAccount(String(raw));
    if (acc?.category === '비용' && acc.code.startsWith('8')) return acc.code;
  }
  return '848';
}

export interface PrepareExpenseBudgetOptions {
  cardTransactionId?: string;
  alreadySpent?: boolean;
}

export async function prepareExpenseBudget(
  db: Firestore, company_code: string, requesterUid: string, payload: any, options?: PrepareExpenseBudgetOptions
) {
  let date = payload.date || toKstDateString();
  const isAlreadySpent = Boolean(options?.cardTransactionId || options?.alreadySpent);
  if (payload.date && !IsoDateSchema.safeParse(payload.date).success) {
    if (isAlreadySpent) {
      date = normalizeUsageDate(payload.date) ?? toKstDateString();
    } else {
      const err: any = new Error('증빙일 형식이 올바르지 않습니다.');
      Object.assign(err, { status: 400, code: 'INVALID_DATE' });
      throw err;
    }
  }

  const userDoc = await db.collection('Users').doc(requesterUid).get();
  const userData = userDoc.data() || {};
  const rawDeptIds: string[] = Array.isArray(userData.dept_ids) ? userData.dept_ids : (userData.dept_id ? [userData.dept_id] : []);
  const deptsSnap = await db.collection('Companies').doc(company_code).collection('Departments').get();
  const allDeptIds = new Set((deptsSnap.docs || []).map(d => d.id));
  const validDeptIds = Array.from(new Set(rawDeptIds.filter(id => allDeptIds.has(id))));

  let isFinanceWriter = userData.role === 'master' || userData.role === 'admin';
  if (payload.department_id && !isFinanceWriter) {
    try {
      const breakdown = await getEffectivePermissionBreakdownBatch(requesterUid, company_code, ['canWriteFinance'], db);
      isFinanceWriter = breakdown.find(b => b.moduleKey === 'canWriteFinance')?.allowed ?? false;
    } catch {
      isFinanceWriter = false;
    }
  }
  const kind = options?.cardTransactionId ? 'CARD' : (options?.alreadySpent ? 'QUICK' : 'REQUEST');

  let department_id: string | null = null;
  try {
    department_id = resolveDepartment({ deptIds: validDeptIds, requested: payload.department_id, isFinanceWriter, kind, allDeptIds });
  } catch (e: any) {
    e.status = e.statusCode || e.status || 400;
    throw e;
  }

  const year = date.slice(0, 4);
  const accountCode = sanitizeExpenseAccountCode(payload.account_code);
  let evalRes: any = { level: 'NONE', scope: null, line_id: null, projected_pct: null };
  let lineDoc: any = null;

  if (department_id) {
    const { policy } = await loadPolicy(db, company_code);
    const lineSnap = await db.collection('Companies').doc(company_code).collection('Budgets').doc(`${year}_${department_id}`).get();
    lineDoc = lineSnap.exists ? lineSnap : null;
    const deptJournals = await loadDeptJournals(db, company_code, department_id, year);
    const lineData = lineDoc ? ({ id: lineDoc.id, ...lineDoc.data() } as BudgetDoc) : null;
    evalRes = evaluateRequest({
      line: lineData, policy, deptJournals, accountCode, date, amount: Number(payload.amount) || 0,
    });
  }

  const alreadySpent = Boolean(options?.cardTransactionId || options?.alreadySpent);
  const isOwner = userData.rank === '대표' || userData.role === 'master';
  const budgetCheck: any = {
    line_id: evalRes.line_id, level: evalRes.level, scope: evalRes.scope, projected_pct: evalRes.projected_pct, checked_at: new Date().toISOString(),
  };

  let budgetOverride: any = null;
  let appendApprover: any = null;

  if (evalRes.level === 'BLOCK') {
    if (alreadySpent) {
      budgetCheck.level = 'BLOCK_BYPASSED';
      budgetCheck.bypass_reason = 'ALREADY_SPENT';
    } else if (isOwner) {
      budgetCheck.level = 'BLOCK_BYPASSED';
      budgetCheck.bypass_reason = 'OWNER_REQUEST';
    } else {
      if (payload.budget_override_request !== true) {
        const deptName = lineDoc?.data()?.department || '부서';
        const scopeText = evalRes.scope === 'ACCOUNT' ? '계정' : '부서';
        const pctText = evalRes.projected_pct != null ? `${evalRes.projected_pct.toFixed(1)}%` : '';
        const err: any = new Error(`예산 차단: ${deptName} ${scopeText} 한도 초과 (${pctText}). 대표 승인 요청으로 상신할 수 있습니다.`);
        Object.assign(err, { status: 409, code: 'BUDGET_BLOCKED', budget_check: budgetCheck });
        throw err;
      }

      const ceoSnap = await db.collection('Users').where('company_code', '==', company_code).where('rank', '==', '대표').limit(1).get();
      let ceo = ceoSnap.docs[0];
      if (!ceo) {
        const masterSnap = await db.collection('Users').where('company_code', '==', company_code).where('role', '==', 'master').limit(1).get();
        ceo = masterSnap.docs[0];
      }
      if (!ceo) {
        const err: any = new Error('대표 계정이 없어 차단을 해제할 수 없습니다.');
        Object.assign(err, { status: 400, code: 'NO_CEO_FOR_OVERRIDE' });
        throw err;
      }

      const existingLine = Array.isArray(payload.approval_line) ? payload.approval_line : [];
      const lastApprover = existingLine[existingLine.length - 1];
      const lastUid = lastApprover?.approverUid || lastApprover?.uid;
      if (existingLine.length > 0 && lastUid !== ceo.id) {
        appendApprover = {
          uid: ceo.id, approverUid: ceo.id, name: ceo.data()?.user_name || ceo.data()?.name || '대표', rank: '대표', status: 'PENDING', reason: 'BUDGET_OVERRIDE',
        };
      }

      const blockFromPct = evalRes.scope === 'ACCOUNT' ? lineDoc?.data()?.account_limits?.[accountCode]?.block_from_pct : lineDoc?.data()?.block_from_pct;
      budgetOverride = {
        scope: evalRes.scope, projected_pct: evalRes.projected_pct, block_from_pct: blockFromPct ?? null, requested_at: new Date().toISOString(),
      };
    }
  }

  return { department_id, date, budget_check: budgetCheck, budget_override: budgetOverride, appendApprover };
}

export async function notifyBudgetCrossing(params: {
  db: Firestore; company_code: string; department_id?: string | null; account_code?: string | null; date: string; amount: number;
}) {
  const { db, company_code, department_id, account_code, date, amount } = params;
  if (!department_id || !amount || amount <= 0) return;

  try {
    const year = date.slice(0, 4);
    const lineDoc = await db.collection('Companies').doc(company_code).collection('Budgets').doc(`${year}_${department_id}`).get();
    if (!lineDoc.exists) return;
    const line = lineDoc.data() as BudgetDoc;
    const { policy } = await loadPolicy(db, company_code);
    const ctrlSet = new Set(policy.controlled_accounts);
    const code = sanitizeExpenseAccountCode(account_code);
    if (!ctrlSet.has(code)) return;

    const journals = await loadDeptJournals(db, company_code, department_id, year);
    let afterDept = 0, afterAcctMonth = 0, afterAcctYear = 0;
    const ym = date.slice(0, 7);
    for (const j of journals) {
      if (!isJournalCountable(j.status)) continue;
      for (const { code: c, net } of get8xxNetLines(j.lines)) {
        if (ctrlSet.has(c)) afterDept += net;
        if (c === code) { afterAcctYear += net; if (j.date?.slice(0, 7) === ym) afterAcctMonth += net; }
      }
    }

    const beforeDept = afterDept - amount;
    const deptBeforePct = line.total_allocated > 0 ? (beforeDept / line.total_allocated) * 100 : 0;
    const deptAfterPct = line.total_allocated > 0 ? (afterDept / line.total_allocated) * 100 : 0;

    let acctBeforePct = 0, acctAfterPct = 0;
    const lim = line.account_limits?.[code];
    if (lim && lim.amount > 0) {
      const used = lim.period === 'MONTH' ? afterAcctMonth : afterAcctYear;
      acctAfterPct = (used / lim.amount) * 100;
      acctBeforePct = ((used - amount) / lim.amount) * 100;
    }

    const cross100 = (deptBeforePct < 100 && deptAfterPct >= 100) || (lim && lim.amount > 0 && acctBeforePct < 100 && acctAfterPct >= 100);
    const cross80 = (deptBeforePct < 80 && deptAfterPct >= 80) || (lim && lim.amount > 0 && acctBeforePct < 80 && acctAfterPct >= 80);
    if (!cross100 && !cross80) return;

    const levelType = cross100 ? 'WARNING' : 'INFO';
    const deptName = line.department || '부서';
    const title = cross100 ? `[예산 초과] ${deptName} ${year}` : `[예산 80% 도달] ${deptName} ${year}`;
    const maxPct = Math.max(deptAfterPct, acctAfterPct).toFixed(1);
    const message = `${deptName}의 예산 집행률이 ${maxPct}%에 도달했습니다.`;

    const deptDoc = await db.collection('Companies').doc(company_code).collection('Departments').doc(department_id).get();
    const recipients = [deptDoc.data()?.head_uid, deptDoc.data()?.executive_uid].filter(Boolean);
    if (recipients.length > 0) {
      await NotificationTriggerService.sendNotification(company_code, { title, message, type: levelType, recipients });
    }
    await NotificationTriggerService.sendNotification(company_code, { title, message, type: levelType });
  } catch (err) {
    console.warn('[notifyBudgetCrossing] notification failed (ignored):', err);
  }
}
