import { findAccount } from '@/lib/finance/accountChart';
import { JournalEntrySchema, assertBalanced } from '@/validators/journalEntry.schema';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { getPostingMode, resolveEntryStatus } from '@/lib/finance/postingMode';
import { toKstDateString } from '@/lib/kst';
import { FieldValue } from 'firebase-admin/firestore';
import { assertMonthOpen, AccountingMonthLockedError } from '@/lib/finance/monthLock';
export interface BuildPayrollJournalParams {
  payrollId: string; gross: number; deduction: number; netPay: number;
  status?: 'DRAFT' | 'POSTED'; uid?: string; date: string;
  employeeName?: string; month?: string; branch?: string; category?: string;
}
export interface BuildPaymentJournalParams {
  payrollId: string; netPay: number; status?: 'DRAFT' | 'POSTED';
  uid?: string; date: string; employeeName?: string; branch?: string;
}
export const AMOUNT_FIELDS = [
  'base_salary', 'bonus', 'meals', 'car_allowance', 'child_allowance', 'tenure_allowance', 'other_allowance',
  'health', 'long_term_care', 'pension', 'employment', 'income_tax', 'local_tax', 'other_deduction', 'deduction', 'net_pay',
];
export const PAYROLL_UPDATE_WHITELIST = [
  ...AMOUNT_FIELDS, 'working_days', 'total_working_hours', 'overtime_hours', 'extended_hours',
  'night_hours', 'holiday_hours', 'hourly_wage', 'dependents', 'children_8_20', 'withholding_rate', 'status', 'tax_type', 'is_external',
];
export function buildPayrollJournal({
  payrollId, gross, deduction, netPay, status = 'DRAFT', uid = 'HR_SERVICE',
  date, employeeName = '직원', month = '', branch = '본사', category = '인건비/급여',
}: BuildPayrollJournalParams) {
  const acc = (c: string, def: string) => findAccount(c)?.name || def;
  const lines = [{ account_code: '801', account_name: acc('801', '급여'), debit: gross, credit: 0, memo: `급여지급 (${employeeName})` }];
  if (deduction > 0) lines.push({ account_code: '254', account_name: acc('254', '예수금'), debit: 0, credit: deduction, memo: `급여공제 (${employeeName})` });
  if (netPay > 0) lines.push({ account_code: '253', account_name: acc('253', '미지급금'), debit: 0, credit: netPay, memo: `급여실지급액 (${employeeName})` });
  const parsed = JournalEntrySchema.parse({
    type: 'MANUAL' as const, date, total_amount: gross, description: `[급여명세] ${employeeName} (${month})`,
    status, category, branch, source: 'PAYROLL', source_doc_id: payrollId, lines, created_by: uid,
  });
  assertBalanced(parsed);
  return parsed;
}
export function buildPayrollPaymentJournal({
  payrollId, netPay, status = 'DRAFT', uid = 'HR_SERVICE', date, employeeName = '직원', branch = '본사',
}: BuildPaymentJournalParams) {
  if (netPay <= 0) throw new Error('지급 전표의 실지급액은 0보다 커야 합니다.');
  const acc = (c: string, def: string) => findAccount(c)?.name || def;
  const lines = [
    { account_code: '253', account_name: acc('253', '미지급금'), debit: netPay, credit: 0, memo: `급여지급 완료 (${employeeName})` },
    { account_code: '103', account_name: acc('103', '보통예금'), debit: 0, credit: netPay, memo: `급여지급 완료 (${employeeName})` },
  ];
  const parsed = JournalEntrySchema.parse({
    type: 'MANUAL' as const, date, total_amount: netPay, description: `[급여지급] ${employeeName}`,
    status, category: '인건비/급여', branch, source: 'PAYROLL_PAYMENT', source_doc_id: payrollId, lines, created_by: uid,
  });
  assertBalanced(parsed);
  return parsed;
}

export function validateAmounts(data: Record<string, any>): string | null {
  for (const f of AMOUNT_FIELDS) {
    const v = data[f];
    if (v !== undefined && v !== null && v !== '') {
      const n = Number(v);
      if (isNaN(n) || !Number.isInteger(n) || n < 0) return `금액 필드(${f})는 0 이상의 정수여야 합니다.`;
    }
  }
  return null;
}
export function validateTaxOptions(data: Record<string, any>): string | null {
  const c = data.children_8_20, w = data.withholding_rate;
  if (c !== undefined && c !== null && c !== '' && (isNaN(Number(c)) || !Number.isInteger(Number(c)) || Number(c) < 0 || Number(c) > 20)) {
    return '8~20세 자녀 수는 0 이상 20 이하의 정수여야 합니다.';
  }
  if (w !== undefined && w !== null && w !== '' && ![80, 100, 120].includes(Number(w))) {
    return '원천징수 비율은 80, 100, 120 중 하나여야 합니다.';
  }
  return null;
}
export async function isPayrollMonthLocked(adminDb: any, company_code: string, month: string): Promise<boolean> {
  if (!month || !/^\d{4}-\d{2}$/.test(month)) return false;
  try {
    const snap = await adminDb.collection('Companies').doc(company_code).collection('PayrollLocks').doc(month).get();
    return Boolean(snap.exists && snap.data()?.locked);
  } catch { return false; }
}
export interface HandlePayrollPutParams {
  adminDb: any; company_code: string; payrollId: string;
  existingPayroll?: Record<string, any>; updateFields: Record<string, any>; uid: string; role?: string;
}
export async function handlePayrollPutSync({
  adminDb, company_code, payrollId, updateFields, uid, role,
}: HandlePayrollPutParams): Promise<{ error?: string; code?: string; status?: number; safeUpdates?: Record<string, any> }> {
  const valError = validateAmounts(updateFields) || validateTaxOptions(updateFields);
  if (valError) return { error: valError, status: 400 };
  const ent = await checkModuleEntitlement(company_code, 'finance', role);
  const pMode = await getPostingMode(adminDb, company_code);
  const col = (name: string) => adminDb.collection('Companies').doc(company_code).collection(name);
  const payrollRef = col('Payrolls').doc(payrollId);
  const newPaymentJournalRef = col('JournalEntries').doc();
  return await adminDb.runTransaction(async (transaction: any) => {
    const payrollSnap = await transaction.get(payrollRef);
    if (!payrollSnap.exists) return { error: '급여 명세서를 찾을 수 없습니다.', status: 404 };
    const existingPayroll = payrollSnap.data() || {};
    const month = (existingPayroll.month || updateFields.month || '') as string;
    const lockRef = (month && /^\d{4}-\d{2}$/.test(month)) ? col('PayrollLocks').doc(month) : null;
    const lockSnap = lockRef ? await transaction.get(lockRef) : null;
    if (lockSnap?.exists && Boolean(lockSnap.data()?.locked)) {
      return { error: '해당 월의 급여는 마감되어 변경할 수 없습니다.', code: 'PAYROLL_MONTH_LOCKED', status: 409 };
    }

    const jRef = existingPayroll.journal_entry_id ? col('JournalEntries').doc(existingPayroll.journal_entry_id) : null;
    const jSnap = jRef ? await transaction.get(jRef) : null;
    const pjRef = existingPayroll.payment_journal_id ? col('JournalEntries').doc(existingPayroll.payment_journal_id) : null;
    const pjSnap = pjRef ? await transaction.get(pjRef) : null;
    const safeUpdates: Record<string, any> = {};
    for (const k of PAYROLL_UPDATE_WHITELIST) {
      if (Object.prototype.hasOwnProperty.call(updateFields, k)) safeUpdates[k] = updateFields[k];
    }
    const curStatus = existingPayroll.status;
    const targetStatus = updateFields.status;
    let deletePj = false;
    let createPjData: any = null;
    if (curStatus === 'PAID') {
      if (targetStatus !== 'UNPAID' || AMOUNT_FIELDS.some((f) => f !== 'net_pay' && updateFields[f] !== undefined)) {
        return { error: '지급 완료된 급여 명세서는 수정할 수 없습니다.', status: 409 };
      }
      if (pjSnap?.exists) {
        const st = pjSnap.data()?.status;
        if (st === 'POSTED') {
          return { error: '확정된 지급 전표가 있어 지급 완료를 취소할 수 없습니다. 회계에서 역분개 후 취소하세요.', code: 'PAYMENT_JOURNAL_POSTED', status: 409 };
        }
        if (st === 'DRAFT') deletePj = true;
      }
      Object.assign(safeUpdates, { status: 'UNPAID', paid_at: null, paid_by: null, payment_journal_id: null });
    }
    if (curStatus !== 'PAID' && targetStatus === 'PAID') {
      if (ent.allowed && !existingPayroll.payment_journal_id && Number(existingPayroll.net_pay || 0) > 0) {
        const pj = buildPayrollPaymentJournal({
          payrollId, netPay: Number(existingPayroll.net_pay), status: resolveEntryStatus(pMode, 'AUTO'),
          uid, date: toKstDateString(), employeeName: existingPayroll.employee_name || '직원', branch: existingPayroll.branch || '본사',
        });
        createPjData = { ...pj, created_at: FieldValue.serverTimestamp() };
        safeUpdates.payment_journal_id = newPaymentJournalRef.id;
      }
      Object.assign(safeUpdates, { status: 'PAID', paid_at: new Date().toISOString(), paid_by: uid });
    }
    const toInt = (v: any) => Math.floor(Number(v) || 0);
    const amountChanged = AMOUNT_FIELDS.filter((f) => f !== 'net_pay' && updateFields[f] !== undefined);
    let updateJData: any = null;
    if (amountChanged.length > 0 && curStatus !== 'PAID') {
      const m = { ...existingPayroll, ...safeUpdates };
      const gF = ['base_salary', 'bonus', 'meals', 'car_allowance', 'child_allowance', 'tenure_allowance', 'other_allowance'];
      const gross = gF.reduce((s, k) => s + toInt(m[k]), 0);
      const dF = ['health', 'long_term_care', 'pension', 'employment', 'income_tax', 'local_tax', 'other_deduction'];
      const ded = dF.some((k) => toInt(m[k]) !== 0) ? dF.reduce((s, k) => s + toInt(m[k]), 0) : toInt(m.deduction);
      if (gross <= 0) return { error: '총지급액은 0보다 커야 합니다.', status: 400 };
      if (ded > gross) return { error: '공제액은 총지급액을 초과할 수 없습니다.', status: 400 };
      safeUpdates.net_pay = gross - ded;

      if (jSnap?.exists) {
        if (jSnap.data()?.status === 'POSTED') {
          return { error: '확정된 전표가 있어 수정할 수 없습니다. 회계에서 역분개 후 수정하세요.', code: 'PAYROLL_JOURNAL_POSTED', status: 409 };
        }
        if (jSnap.data()?.status === 'DRAFT') {
          const dateStr = typeof month === 'string' && /^\d{4}-\d{2}$/.test(month) ? `${month}-01` : toKstDateString();
          const upJournal = buildPayrollJournal({
            payrollId, gross, deduction: ded, netPay: safeUpdates.net_pay, status: resolveEntryStatus(pMode, 'AUTO'),
            uid, date: dateStr, employeeName: existingPayroll.employee_name || '직원', month, branch: existingPayroll.branch || '본사',
          });
          updateJData = { total_amount: gross, lines: upJournal.lines, updated_at: FieldValue.serverTimestamp() };
        }
      }
    }
    const prevHist = Array.isArray(existingPayroll.revision_history) ? existingPayroll.revision_history : [];
    safeUpdates.revision_history = [...prevHist, { at: new Date().toISOString(), by: uid, changed_fields: Object.keys(safeUpdates) }].slice(-20);
    safeUpdates.updated_at = FieldValue.serverTimestamp();
    safeUpdates.updated_by = uid;
    try {
      if (createPjData) {
        await assertMonthOpen(adminDb, company_code, toKstDateString(), transaction);
      }
      if (updateJData && jRef) {
        const dateStr = typeof month === 'string' && /^\d{4}-\d{2}$/.test(month) ? `${month}-01` : toKstDateString();
        await assertMonthOpen(adminDb, company_code, dateStr, transaction);
      }
    } catch (err: any) {
      if (err instanceof AccountingMonthLockedError || err?.code === 'ACCOUNTING_MONTH_LOCKED') {
        return { error: `${err.month}은 회계 마감된 달입니다`, code: 'ACCOUNTING_MONTH_LOCKED', status: 409 };
      }
      throw err;
    }
    if (deletePj && pjRef) transaction.delete(pjRef);
    if (createPjData) transaction.set(newPaymentJournalRef, createPjData);
    if (updateJData && jRef) transaction.update(jRef, updateJData);
    transaction.update(payrollRef, safeUpdates);
    return { safeUpdates };
  });
}
