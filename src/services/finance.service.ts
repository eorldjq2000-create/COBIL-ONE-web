import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { ExpensePayload } from '@/validators/finance.schema';
import { toKstDateString } from '@/lib/kst';
import { buildExpenseJournal } from '@/services/budget/expenseJournal';
import { assertMonthOpen } from '@/lib/finance/monthLock';
import { docBranchUid, resolveActorBranchUid } from '@/lib/branch/docBranch';

export class FinanceService {
  /** 지출 등록 트랜잭션 (멱등성 보장 및 회계 전표 자동 연동) */
  static async createExpense(company_code: string, payload: ExpensePayload, uid: string, actorOrBranch?: any) {
    const db = getFirestore();
    const actorBranch = actorOrBranch
      ? docBranchUid({ actor: actorOrBranch })
      : await resolveActorBranchUid(db, company_code, uid);
    const idempotencyRef = db.collection('Companies').doc(company_code).collection('System_Idempotency_Logs').doc(payload.idempotency_key);
    const expenseRef = db.collection('Companies').doc(company_code).collection('Expenses').doc();
    const journalRef = db.collection('Companies').doc(company_code).collection('JournalEntries').doc();

    return await db.runTransaction(async (transaction) => {
      const idLogDoc = await transaction.get(idempotencyRef);
      if (idLogDoc.exists) throw new Error('Idempotency collision: Duplicate request detected');

      await assertMonthOpen(db, company_code, payload.date, transaction);

      if (payload.department_id && payload.department_id !== 'COMMON') {
        const deptRef = db.collection('Companies').doc(company_code).collection('Departments').doc(payload.department_id);
        const deptDoc = await transaction.get(deptRef);
        if (!deptDoc.exists) {
          const err: any = new Error('부서를 찾을 수 없습니다');
          Object.assign(err, { statusCode: 404, code: 'DEPT_NOT_FOUND' });
          throw err;
        }
      }

      const safeAmount = Math.floor(payload.amount);
      const journalEntry = buildExpenseJournal({
        title: payload.title, category: payload.category, amount: safeAmount, date: payload.date,
        branch: payload.branch, memo: payload.memo, created_by: uid, account_code: payload.account_code || '848',
        department_id: payload.department_id ?? null, source: 'EXPENSE_CALENDAR', description: `[직접등록] ${payload.title}`,
      });

      if (journalEntry) {
        transaction.set(journalRef, {
          ...journalEntry,
          created_at: FieldValue.serverTimestamp(),
          branch_uid: actorBranch,
        });
      }

      const expenseData = {
        title: payload.title, category: payload.category, amount: safeAmount, date: payload.date,
        branch: payload.branch, memo: payload.memo || '', account_code: payload.account_code || '848',
        department_id: payload.department_id ?? null, journal_id: journalEntry ? journalRef.id : null,
        created_at: FieldValue.serverTimestamp(), created_by: uid, status: 'APPROVED',
      };
      transaction.set(expenseRef, expenseData);

      transaction.set(idempotencyRef, {
        action: 'CREATE_EXPENSE', expense_id: expenseRef.id, journal_id: journalEntry ? journalRef.id : null,
        created_at: FieldValue.serverTimestamp(), created_by: uid,
      });

      return {
        expenseId: expenseRef.id, journalId: journalEntry ? journalRef.id : null,
        posting: journalEntry ? {
          department_id: payload.department_id ?? null, account_code: payload.account_code || '848',
          date: payload.date, amount: safeAmount,
        } : null,
      };
    });
  }

  /** 결재 승인 시 회계 전표 및 지출 문서 트랜잭션 내 일괄 생성 */
  static async createApprovedExpenseAndJournalInTransaction(
    db: FirebaseFirestore.Firestore, t: FirebaseFirestore.Transaction, company_code: string,
    payload: {
      title: string; category?: string; amount: number; date?: string; branch?: string;
      memo?: string; created_by: string; approval_doc_id?: string; account_code?: string;
      department_id?: string | null;
      branch_uid?: string;
    },
    actorOrBranch?: any
  ) {
    const branchUid = actorOrBranch
      ? docBranchUid({ source: payload, actor: actorOrBranch })
      : (payload.branch_uid
        ? docBranchUid({ source: payload })
        : await resolveActorBranchUid(db, company_code, payload.created_by));
    const expenseRef = db.collection('Companies').doc(company_code).collection('Expenses').doc();
    const journalRef = db.collection('Companies').doc(company_code).collection('JournalEntries').doc();
    const safeAmount = Math.floor(payload.amount || 0);
    const isValidDate = typeof payload.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(payload.date);
    const todayStr = isValidDate ? payload.date! : toKstDateString();

    await assertMonthOpen(db, company_code, todayStr);

    const parsedJournal = buildExpenseJournal({
      title: payload.title, category: payload.category || '지출결의', amount: safeAmount, date: todayStr,
      branch: payload.branch || '본사', memo: payload.memo, created_by: payload.created_by,
      approval_doc_id: payload.approval_doc_id, account_code: payload.account_code,
      department_id: payload.department_id ?? null, source: 'APPROVAL_EXPENSE',
      source_doc_id: payload.approval_doc_id || expenseRef.id,
    });

    t.set(expenseRef, {
      title: payload.title, category: payload.category || '지출결의', amount: safeAmount, date: todayStr,
      branch: payload.branch || '본사', memo: payload.memo || '', approval_doc_id: payload.approval_doc_id || null,
      department_id: payload.department_id ?? null, journal_id: parsedJournal ? journalRef.id : null,
      created_at: FieldValue.serverTimestamp(), created_by: payload.created_by, status: 'APPROVED',
    });

    if (!parsedJournal) return { expenseId: expenseRef.id, journalId: null, posting: null };

    t.set(journalRef, { ...parsedJournal, created_at: FieldValue.serverTimestamp(), branch_uid: branchUid });
    const expCode = parsedJournal.lines?.[0]?.account_code || payload.account_code || '848';
    return {
      expenseId: expenseRef.id, journalId: journalRef.id,
      posting: { department_id: payload.department_id ?? null, account_code: expCode, date: todayStr, amount: safeAmount },
    };
  }

  /** 지출 전표 삭제 (재무 쓰기 권한자, 연결 전표 VOID 처리) */
  static async deleteExpense(company_code: string, expenseId: string, uid: string, isFinanceWriter: boolean) {
    const db = getFirestore();
    const expenseRef = db.collection('Companies').doc(company_code).collection('Expenses').doc(expenseId);

    return await db.runTransaction(async (transaction) => {
      const doc = await transaction.get(expenseRef);
      if (!doc.exists) {
        const err: any = new Error('Expense not found');
        Object.assign(err, { statusCode: 404, code: 'NOT_FOUND' });
        throw err;
      }

      const data = doc.data();
      if (data?.approval_doc_id) {
        const err: any = new Error('결재를 통해 생성된 지출 문서는 직접 삭제할 수 없습니다.');
        Object.assign(err, { statusCode: 409, status: 409, code: 'EXPENSE_HAS_APPROVAL' });
        throw err;
      }

      if (!isFinanceWriter && data?.created_by !== uid) {
        const err: any = new Error('Permission Denied');
        Object.assign(err, { statusCode: 403, code: 'FORBIDDEN' });
        throw err;
      }

      let journalDoc: any = null;
      let journalRef: any = null;
      if (data?.journal_id) {
        journalRef = db.collection('Companies').doc(company_code).collection('JournalEntries').doc(data.journal_id);
        journalDoc = await transaction.get(journalRef);
      }

      const jDate = journalDoc?.data()?.date;
      if (journalDoc?.exists && jDate) {
        await assertMonthOpen(db, company_code, String(jDate), transaction);
      }

      if (journalDoc?.exists && journalDoc.data()?.status !== 'VOID') {
        transaction.update(journalRef, { status: 'VOID', voided_by: uid, voided_at: FieldValue.serverTimestamp() });
      }

      transaction.delete(expenseRef);
      return { success: true };
    });
  }
}
