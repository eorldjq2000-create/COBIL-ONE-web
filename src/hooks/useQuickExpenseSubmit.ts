"use client";

import { useState } from 'react';
import { useApiClient } from '@/lib/apiClient';

export function useQuickExpenseSubmit() {
  const [submitting, setSubmitting] = useState(false);
  const apiFetch = useApiClient();

  const submitExpenseDraft = async (company_code: string, userName: string, amount: number, memo: string, receiptUrl?: string) => {
    setSubmitting(true);
    try {
      const res = await apiFetch('/api/finance/quick-expense', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount,
          memo,
          receiptUrl
        })
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || '간이지출 등록 중 오류가 발생했습니다.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return { submitting, submitExpenseDraft };
}
