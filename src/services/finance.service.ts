import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { ExpensePayload } from '@/validators/finance.schema';

export class FinanceService {
  /**
   * 지출 결의/전표 생성 트랜잭션 (멱등성 보장 및 단가 무결성 검증)
   */
  static async createExpense(companyCode: string, payload: ExpensePayload, uid: string) {
    const db = getFirestore();
    const idempotencyRef = db.collection('Companies').doc(companyCode).collection('System_Idempotency_Logs').doc(payload.idempotency_key);
    const expenseRef = db.collection('Companies').doc(companyCode).collection('Expenses').doc();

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
        status: "PENDING" // 해커가 APPROVED로 보내도 백엔드에서 무조건 PENDING 강제 덮어쓰기 (권한 위조 차단)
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
   * 지출 전표 삭제 (본인이거나 마스터)
   */
  static async deleteExpense(companyCode: string, expenseId: string, uid: string, isMasterOrAdmin: boolean) {
    const db = getFirestore();
    const expenseRef = db.collection('Companies').doc(companyCode).collection('Expenses').doc(expenseId);
    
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
