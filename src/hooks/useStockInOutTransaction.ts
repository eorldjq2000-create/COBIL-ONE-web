import { useState } from 'react';
import { v2AuthFetch } from '@/lib/v2/authFetch';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function useStockInOutTransaction() {
  const [submitting, setSubmitting] = useState(false);

  const executeStockTransaction = async (
    company_code: string,
    userName: string,
    materialCode: string,
    qty: number,
    type: 'IN' | 'OUT',
    listId: string
  ) => {
    setSubmitting(true);
    try {
      const headers = company_code ? { 'x-company-id': company_code } : undefined;
      let itemId = UUID_REGEX.test(materialCode) ? materialCode : '';
      if (!itemId) {
        const itemRes = await v2AuthFetch(`/api/v2/r/items?sku=${encodeURIComponent(materialCode)}&limit=1`, { headers });
        if (itemRes.ok) {
          const itemData = await itemRes.json();
          itemId = itemData.rows?.[0]?.id || '';
        }
      }
      if (!itemId) throw new Error('품목 정보를 찾을 수 없습니다.');

      let locationId = '';
      if (UUID_REGEX.test(listId)) {
        const locRes = await v2AuthFetch(`/api/v2/r/stock-locations?warehouse_id=${encodeURIComponent(listId)}&limit=1`, { headers });
        if (locRes.ok) {
          const locData = await locRes.json();
          locationId = locData.rows?.[0]?.id || listId;
        } else {
          locationId = listId;
        }
      } else {
        const locRes = await v2AuthFetch('/api/v2/r/stock-locations?limit=1', { headers });
        if (locRes.ok) {
          const locData = await locRes.json();
          locationId = locData.rows?.[0]?.id || '';
        }
      }
      if (!locationId) throw new Error('창고 위치 정보를 찾을 수 없습니다.');

      const res = await v2AuthFetch('/api/v2/inventory/movements', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
          ...(company_code ? { 'x-company-id': company_code } : {}),
        },
        body: JSON.stringify({
          item_id: itemId,
          from_location_id: type === 'OUT' ? locationId : null,
          to_location_id: type === 'IN' ? locationId : null,
          quantity: Number(qty),
          movement_type: type === 'IN' ? 'RECEIPT' : 'ISSUE',
          source_type: 'MANUAL',
          notes: userName,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error?.message || errData.error || '재고 처리 중 오류가 발생했습니다.');
      }

      // Refresh v2 stock-movements ledger view after posting
      await v2AuthFetch(`/api/v2/r/stock-movements?item_id=${encodeURIComponent(itemId)}&limit=1`, { headers }).catch(() => null);
    } finally {
      setSubmitting(false);
    }
  };

  return { submitting, executeStockTransaction };
}
