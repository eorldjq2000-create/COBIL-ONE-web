import type { Firestore } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import { z } from 'zod';
import { IdemKeySchema, ExpenseAccountSchema, IsoDateSchema, DeptKeySchema } from '@/validators/budget.schema';
import { toKstDateString, toKstYearMonth } from '@/lib/kst';
import { resolveDepartment } from '@/lib/finance/budgetControl';
import { loadPolicy } from '@/services/budget/budgetActuals';
import { buildExpenseJournal } from '@/services/budget/expenseJournal';
import { notifyBudgetCrossing } from '@/services/budget/expenseBudgetGate';
import { createApprovalRequest } from '@/services/approval/approvalCreation';
import { getEffectivePermissionBreakdownBatch } from '@/utils/permissions/serverPermissions';
import { assertMonthOpen } from '@/lib/finance/monthLock';
import { docBranchUid } from '@/lib/branch/docBranch';

export const QuickExpenseInputSchema = z.object({
  idempotency_key: IdemKeySchema,
  amount: z.number().int().min(1).max(100_000_000),
  memo: z.string().trim().max(200).default(''),
  receipt_url: z.string().url().max(500),
  account_code: ExpenseAccountSchema.default('848'),
  date: IsoDateSchema.optional(),
  department_id: DeptKeySchema.optional(),
}).strict();

export type QuickExpenseInput = z.infer<typeof QuickExpenseInputSchema>;

export async function processQuickExpense(
  db: Firestore, company_code: string, uid: string, userData: any, payload: QuickExpenseInput
): Promise<{ success: boolean; duplicate?: boolean; mode?: string; expense_id?: string; journal_id?: string | null; approval_id?: string; budget?: any; }> {
  const allowedDomains = [process.env.R2_PUBLIC_DOMAIN, process.env.NEXT_PUBLIC_R2_PUBLIC_URL, 'https://assets.cobil.kr']
    .filter((d): d is string => Boolean(d && typeof d === 'string' && d.trim()))
    .map(d => d.trim().replace(/\/+$/, ''));
  if (!allowedDomains.some(d => payload.receipt_url.startsWith(`${d}/uploads/${company_code}/`))) {
    const err: any = new Error('영수증 파일 주소가 올바르지 않습니다.');
    Object.assign(err, { status: 400, code: 'RECEIPT_INVALID' });
    throw err;
  }

  const todayStr = toKstDateString();
  const dateStr = payload.date || todayStr;
  if (dateStr > todayStr) {
    const err: any = new Error('사용일은 오늘 이후일 수 없습니다.');
    Object.assign(err, { status: 400, code: 'INVALID_DATE' });
    throw err;
  }

  const rawDeptIds: string[] = Array.isArray(userData.dept_ids) ? userData.dept_ids : (userData.dept_id ? [userData.dept_id] : []);
  const deptsSnap = await db.collection('Companies').doc(company_code).collection('Departments').get();
  const allDeptIds = new Set((deptsSnap.docs || []).map(d => d.id));
  const validDeptIds = Array.from(new Set(rawDeptIds.filter(id => allDeptIds.has(id))));

  let isFinanceWriter = userData.role === 'master' || userData.role === 'admin';
  if (payload.department_id && !isFinanceWriter) {
    try {
      const breakdown = await getEffectivePermissionBreakdownBatch(uid, company_code, ['canWriteFinance'], db);
      isFinanceWriter = breakdown.find(b => b.moduleKey === 'canWriteFinance')?.allowed ?? false;
    } catch {
      isFinanceWriter = false;
    }
  }

  let department_id: string | null = null;
  try {
    department_id = resolveDepartment({ deptIds: validDeptIds, requested: payload.department_id, isFinanceWriter, kind: 'QUICK', allDeptIds });
  } catch (e: any) {
    e.status = e.statusCode || e.status || 400;
    throw e;
  }

  const { policy } = await loadPolicy(db, company_code);
  const { single_max, monthly_max } = policy.quick_expense;
  const kstMonth = toKstYearMonth();
  const idempotencyRef = db.collection('Companies').doc(company_code).collection('System_Idempotency_Logs').doc(`quick-${payload.idempotency_key}`);
  const counterRef = db.collection('Companies').doc(company_code).collection('QuickExpenseCounters').doc(`${uid}_${kstMonth}`);

  const txResult = await db.runTransaction(async (transaction) => {
    const idSnap = await transaction.get(idempotencyRef);
    if (idSnap.exists) {
      const data = idSnap.data() || {};
      if (data.mode === 'APPROVAL') {
        if (data.approval_id) {
          return { duplicate: true, mode: 'APPROVAL', approval_id: data.approval_id };
        }
        if (data.status === 'PENDING') {
          let createdMs = 0;
          if (data.created_at?.toMillis) {
            createdMs = data.created_at.toMillis();
          } else if (data.created_at?.toDate) {
            createdMs = data.created_at.toDate().getTime();
          } else if (data.created_at) {
            createdMs = new Date(data.created_at).getTime();
          }
          const isStale = Number.isFinite(createdMs) && createdMs > 0 && (Date.now() - createdMs) > 5 * 60 * 1000;
          if (isStale) {
            transaction.update(idempotencyRef, { created_at: FieldValue.serverTimestamp() });
            return { mode: 'APPROVAL' as const };
          }
          const err: any = new Error('간이지출 결재 요청이 이미 진행 중입니다.');
          Object.assign(err, { status: 409, code: 'QUICK_EXPENSE_IN_PROGRESS' });
          throw err;
        }
      }
      return { duplicate: true, ...data };
    }

    const counterSnap = await transaction.get(counterRef);
    const currentTotal = counterSnap.exists ? (Number(counterSnap.data()?.total) || 0) : 0;
    const isDirect = single_max > 0 && monthly_max > 0 && payload.amount <= single_max && (currentTotal + payload.amount) <= monthly_max;
    if (isDirect) {
      await assertMonthOpen(db, company_code, dateStr, transaction);
    }
    if (!isDirect) {
      transaction.set(idempotencyRef, {
        mode: 'APPROVAL',
        status: 'PENDING',
        created_at: FieldValue.serverTimestamp(),
        created_by: uid,
      });
      return { mode: 'APPROVAL' as const };
    }

    const expenseRef = db.collection('Companies').doc(company_code).collection('Expenses').doc();
    const journalRef = db.collection('Companies').doc(company_code).collection('JournalEntries').doc();
    const safeAmount = Math.floor(payload.amount);

    const journal = buildExpenseJournal({
      title: `[간이지출] ${payload.memo || '간이지출'}`, category: '간이지출', amount: safeAmount,
      date: dateStr, branch: userData.branch || '본사', memo: payload.memo, created_by: uid,
      account_code: payload.account_code, department_id, post_review: 'PENDING',
      source: 'QUICK_EXPENSE', receipt_url: payload.receipt_url, description: `[간이지출] ${payload.memo || '간이지출'}`,
    });
    if (journal) transaction.set(journalRef, { ...journal, created_at: FieldValue.serverTimestamp(), branch_uid: docBranchUid({ actor: userData }) });

    transaction.set(expenseRef, {
      title: `[간이지출] ${payload.memo || ''}`, category: '간이지출', amount: safeAmount,
      date: dateStr, branch: userData.branch || '본사', memo: payload.memo || '', receipt_url: payload.receipt_url,
      status: 'APPROVED', journal_id: journal ? journalRef.id : null, created_by: uid, department_id,
      account_code: payload.account_code, created_at: FieldValue.serverTimestamp(),
    });

    transaction.set(counterRef, { total: currentTotal + safeAmount, updated_at: FieldValue.serverTimestamp() }, { merge: true });
    transaction.set(idempotencyRef, {
      mode: 'DIRECT', expense_id: expenseRef.id, journal_id: journal ? journalRef.id : null,
      created_at: FieldValue.serverTimestamp(), created_by: uid,
    });

    return {
      mode: 'DIRECT' as const, expense_id: expenseRef.id, journal_id: journal ? journalRef.id : null,
      posting: journal ? { department_id, account_code: payload.account_code, date: dateStr, amount: safeAmount } : null,
    };
  });

  if ('duplicate' in txResult && (txResult as any).duplicate) return { success: true, ...txResult };

  if (txResult.mode === 'DIRECT') {
    if (txResult.posting) {
      await notifyBudgetCrossing({
        db, company_code, department_id: txResult.posting.department_id,
        account_code: txResult.posting.account_code, date: txResult.posting.date, amount: txResult.posting.amount,
      }).catch(err => console.warn('[quickExpense direct] notify error:', err));
    }
    return {
      success: true, mode: 'DIRECT', expense_id: txResult.expense_id,
      journal_id: txResult.journal_id, budget: { level: 'NONE', scope: null, projected_pct: null },
    };
  }

  const userName = userData.user_name || userData.name || '담당자';
  let appResult: any;
  try {
    appResult = await createApprovalRequest(
      company_code,
      {
        doc_type: '지출결의서', title: `[간이지출] ${userName} - ${payload.amount.toLocaleString('ko-KR')}원`,
        amount: payload.amount, reason: payload.memo, attached_file_url: payload.receipt_url,
        account_code: payload.account_code, date: dateStr, department_id, idempotency_key: `quick-${payload.idempotency_key}`,
      },
      uid,
      { alreadySpent: true }
    );
  } catch (createErr: any) {
    await idempotencyRef.delete().catch(() => {});
    throw createErr;
  }

  try {
    await idempotencyRef.update({ approval_id: appResult.id, status: 'DONE' });
  } catch {
    await idempotencyRef.update({ approval_id: appResult.id, status: 'DONE' });
  }

  return {
    success: true, mode: 'APPROVAL', approval_id: appResult.id,
    budget: appResult.budget_check || { level: 'NONE', scope: null, projected_pct: null },
  };
}
