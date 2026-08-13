import { useState } from 'react';
import { useApiClient } from '@/lib/apiClient';

export function useStockInOutTransaction() {
  const [submitting, setSubmitting] = useState(false);
  const apiFetch = useApiClient();

  const executeStockTransaction = async (company_code: string, userName: string, materialCode: string, qty: number, type: 'IN' | 'OUT', listId: string) => {
    setSubmitting(true);
    try {
      const res = await apiFetch('/api/inventory/stock-adjust', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          listId,
          materialCode,
          qty,
          type
        })
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || '재고 처리 중 오류가 발생했습니다.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return { submitting, executeStockTransaction };
}

