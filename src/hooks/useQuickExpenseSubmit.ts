"use client";

import { useState } from 'react';
import { writeBatch, collection, doc, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';

export function useQuickExpenseSubmit() {
  const [submitting, setSubmitting] = useState(false);

  const submitExpenseDraft = async (companyCode: string, userName: string, amount: number, memo: string, receiptUrl?: string) => {
    setSubmitting(true);
    try {
      const batch = writeBatch(db);
      const expRef = doc(collection(db, 'Expenses'));
      const appRef = doc(collection(db, 'ApprovalDocs'));

      batch.set(expRef, {
        company_code: companyCode,
        amount,
        description: memo,
        status: 'draft',
        receipt_url: receiptUrl || null,
        created_at: serverTimestamp(),
      });

      batch.set(appRef, {
        company_code: companyCode,
        title: `[간이지출전표] ${userName} - ₩${amount.toLocaleString()}`,
        requester: userName,
        status: 'draft',
        receipt_url: receiptUrl || null,
        created_at: serverTimestamp(),
      });

      await batch.commit();
    } finally {
      setSubmitting(false);
    }
  };

  return { submitting, submitExpenseDraft };
}
