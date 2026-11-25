"use client";

import { useState, useRef } from 'react';
import { useApiClient } from '@/lib/apiClient';

export interface QuickExpenseSubmitParams {
  amount: number;
  memo?: string;
  receipt_url: string;
  account_code?: string;
  date?: string;
  department_id?: string;
  idempotency_key?: string;
}

export interface QuickExpenseSubmitResult {
  success: boolean;
  mode?: 'DIRECT' | 'APPROVAL' | string;
  expense_id?: string;
  journal_id?: string | null;
  approval_id?: string;
  budget?: any;
  duplicate?: boolean;
}

export function useQuickExpenseSubmit() {
  const [submitting, setSubmitting] = useState(false);
  const idempotencyKeyRef = useRef<string>(
    typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : ''
  );
  const apiFetch = useApiClient();

  const resetIdempotencyKey = () => {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      idempotencyKeyRef.current = crypto.randomUUID();
    }
  };

  const submitExpenseDraft = async (
    paramsOrCompany: QuickExpenseSubmitParams | string,
    legacyUserName?: string,
    legacyAmount?: number,
    legacyMemo?: string,
    legacyReceiptUrl?: string
  ): Promise<QuickExpenseSubmitResult> => {
    setSubmitting(true);
    try {
      const isObject = typeof paramsOrCompany === 'object' && paramsOrCompany !== null;
      const params: QuickExpenseSubmitParams = isObject
        ? paramsOrCompany
        : {
            amount: legacyAmount || 0,
            memo: legacyMemo || '',
            receipt_url: legacyReceiptUrl || '',
          };

      const key = params.idempotency_key || idempotencyKeyRef.current || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : '');
      const body: Record<string, any> = {
        idempotency_key: key,
        amount: Math.floor(Number(params.amount)),
        memo: (params.memo || '').trim(),
        receipt_url: params.receipt_url,
        account_code: params.account_code || '848',
      };
      if (params.date) body.date = params.date;
      if (params.department_id) body.department_id = params.department_id;

      const res = await apiFetch('/api/v2/r/expense-claims', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': key,
        },
        body: JSON.stringify(body),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = typeof json.error === 'string' ? json.error : json.error?.message || '간이지출 등록 중 오류가 발생했습니다.';
        throw new Error(msg);
      }
      resetIdempotencyKey();
      return {
        ...json,
        success: json.success ?? true,
        expense_id: json.expense_id ?? json.id,
      };
    } finally {
      setSubmitting(false);
    }
  };

  return {
    submitting,
    submitExpenseDraft,
    idempotencyKey: idempotencyKeyRef.current,
    resetIdempotencyKey,
  };
}
