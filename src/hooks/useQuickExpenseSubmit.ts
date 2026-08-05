import { useState } from 'react';
import { db } from '@/lib/firebase';
import { doc, writeBatch, serverTimestamp } from 'firebase/firestore';

export function useQuickExpenseSubmit() {
  const [submitting, setSubmitting] = useState(false);

  const submitExpenseDraft = async (companyCode: string, userName: string, amount: number, memo: string) => {
    setSubmitting(true);
    try {
      const batch = writeBatch(db);
      const expId = `EXP-${Date.now()}-${crypto.randomUUID().slice(0, 4)}`;
      const appId = `APP-${Date.now()}-${crypto.randomUUID().slice(0, 4)}`;

      // 1. Expense record
      batch.set(doc(db, "Companies", companyCode, "Expenses", expId), {
        id: expId, amount, memo: memo.trim() || "모바일 간이 지출전표", submittedBy: userName, created_at: serverTimestamp(), status: "대기중"
      });

      // 2. Atomic Approval Draft creation
      batch.set(doc(db, "Companies", companyCode, "ApprovalDocs", appId), {
        id: appId, title: `[지출결의] ${memo.trim() || "간체 지출전표"} (${amount}원)`, requester: userName, amount, status: "APPROVAL_PENDING", created_at: serverTimestamp()
      });

      await batch.commit();
    } finally {
      setSubmitting(false);
    }
  };

  return { submitting, submitExpenseDraft };
}
