import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { ExpensePayload } from '@/validators/finance.schema';
import { toKstDateString } from '@/lib/kst';

export class FinanceService {
  /**
   * 지출 결의/전표 생성 트랜잭션 (멱등성 보장 및 단가 무결성 검증)
   */
  static async createExpense(company_code: string, payload: ExpensePayload, uid: string) {
    const db = getFirestore();
    const idempotencyRef = db.collection('Companies').doc(company_code).collection('System_Idempotency_Logs').doc(payload.idempotency_key);
    const expenseRef = db.collection('Companies').doc(company_code).collection('Expenses').doc();

    return await db.runTransaction(async (transaction) => {
      // 1. 멱등성 키 존재 여부 확인 (중복 결제/전표 방지)
      const idLogDoc = await transaction.get(idempotencyRef);
      if (idLogDoc.exists) {
        throw new Error('Idempotency collision: Duplicate request detected');
      }

      // 2. 부동 소수점 오차 방지: Amount는 반드시 정수(Math.floor)로 강제 변환하여 저장
      const safeAmount = Math.floor(payload.amount);

      // 3. 지출 전표 기록
      const expenseData = {
        title: payload.title,
        category: payload.category,
        amount: safeAmount,
        date: payload.date,
        branch: payload.branch,
        memo: payload.memo || "",
        created_at: FieldValue.serverTimestamp(),
        created_by: uid,
        status: "PENDING"
      };

      transaction.set(expenseRef, expenseData);

      // 4. 멱등성 로그 기록
      transaction.set(idempotencyRef, {
        action: 'CREATE_EXPENSE',
        created_at: FieldValue.serverTimestamp(),
        created_by: uid
      });

      return expenseRef.id;
    });
  }

  /**
   * 결재 승인 또는 시스템 자동 연동 시 회계 전표 및 지출 문서 트랜잭션 내 일괄 생성
   */
  static async createApprovedExpenseAndJournalInTransaction(
    db: FirebaseFirestore.Firestore,
    t: FirebaseFirestore.Transaction,
    company_code: string,
    payload: {
      title: string;
      category?: string;
      amount: number;
      date?: string;
      branch?: string;
      memo?: string;
      created_by: string;
      approval_doc_id?: string;
    }
  ) {
    const expenseRef = db.collection('Companies').doc(company_code).collection('Expenses').doc();
    const journalRef = db.collection('Companies').doc(company_code).collection('JournalEntries').doc();

    const safeAmount = Math.floor(payload.amount || 0);
    const todayStr = payload.date || toKstDateString();

    // 1. Expense Document
    t.set(expenseRef, {
      title: payload.title,
      category: payload.category || '지출결의',
      amount: safeAmount,
      date: todayStr,
      branch: payload.branch || '본사',
      memo: payload.memo || '',
      approval_doc_id: payload.approval_doc_id || null,
      created_at: FieldValue.serverTimestamp(),
      created_by: payload.created_by,
      status: 'APPROVED'
    });

    // 2. Journal Entry Document (Accounting Entry)
    t.set(journalRef, {
      date: todayStr,
      type: 'EXPENSE',
      category: payload.category || '여비교통비/복리후생비',
      description: `[승인완료] ${payload.title}`,
      amount: safeAmount,
      branch: payload.branch || '본사',
      source_doc_id: payload.approval_doc_id || expenseRef.id,
      debit_account: '지출/비용합계',
      credit_account: '보통예금',
      created_at: FieldValue.serverTimestamp(),
      created_by: payload.created_by,
      status: 'POSTED'
    });

    return { expenseId: expenseRef.id, journalId: journalRef.id };
  }

  /**
   * 지출 전표 삭제 (본인이거나 마스터)
   */
  static async deleteExpense(company_code: string, expenseId: string, uid: string, isMasterOrAdmin: boolean) {
    const db = getFirestore();
    const expenseRef = db.collection('Companies').doc(company_code).collection('Expenses').doc(expenseId);
    
    return await db.runTransaction(async (transaction) => {
      const doc = await transaction.get(expenseRef);
      if (!doc.exists) {
        throw new Error('Expense not found');
      }
      
      const data = doc.data();
      if (!isMasterOrAdmin && data?.created_by !== uid) {
         throw new Error('Permission Denied');
      }
      
      transaction.delete(expenseRef);
    });
  }
}
