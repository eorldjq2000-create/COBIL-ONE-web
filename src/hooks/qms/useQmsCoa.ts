'use client';

import { useState, useCallback } from 'react';
import { v2AuthFetch } from '@/lib/v2/authFetch';
import { toKstDateString } from '@/lib/kst';

export interface QmsCoaTestItem {
  item_name?: string;
  specification?: string;
  result?: string;
  judgment?: string;
}

export interface QmsCoaData {
  id?: string;
  coa_number?: string;
  inspection_id?: string;
  inspection_number?: string;
  item_code?: string;
  item_name?: string;
  lot_number?: string;
  customer_name?: string;
  test_items?: QmsCoaTestItem[];
  final_judgment?: string;
  remarks?: string;
  issued_by?: string;
  issued_by_name?: string;
  issued_at?: string;
  created_at?: string;
}

export interface IssueCoaParams {
  inspection_id: string;
  customer_name?: string;
  test_items?: QmsCoaTestItem[];
  remarks?: string;
}

function normalizeCoaRow(raw: Record<string, unknown>, fallback?: Partial<IssueCoaParams>): QmsCoaData {
  return {
    ...(raw as QmsCoaData),
    coa_number: (raw.coa_number as string) || (raw.certificate_no as string),
    inspection_id: (raw.inspection_id as string) || (raw.source_id as string) || fallback?.inspection_id,
    issued_at: (raw.issued_at as string) || (raw.issued_on as string) || (raw.created_at as string),
    customer_name: (raw.customer_name as string) || fallback?.customer_name,
    test_items: (raw.test_items as QmsCoaTestItem[]) || fallback?.test_items,
    remarks: (raw.remarks as string) || fallback?.remarks,
  };
}

export function useQmsCoa() {
  const [coa, setCoa] = useState<QmsCoaData | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const open = useCallback((coaData?: QmsCoaData | null) => {
    if (coaData) {
      setCoa(coaData);
    }
    setIsOpen(true);
  }, []);

  const close = useCallback(() => {
    setIsOpen(false);
    setCoa(null);
  }, []);

  const getByInspection = useCallback(
    async (inspectionId: string): Promise<QmsCoaData | null> => {
      setLoading(true);
      try {
        const queryUrl = `/api/v2/r/quality-certificates?source_id=${encodeURIComponent(inspectionId)}`;
        const res = await v2AuthFetch(queryUrl);
        if (res.status === 404) {
          return null;
        }
        if (!res.ok) {
          throw new Error('성적서 조회 실패');
        }
        const data = await res.json();
        const row = data.coa ?? (Array.isArray(data.rows) ? data.rows[0] : data.id ? data : null);
        return row ? normalizeCoaRow(row as Record<string, unknown>, { inspection_id: inspectionId }) : null;
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const issue = useCallback(
    async (params: IssueCoaParams): Promise<QmsCoaData | null> => {
      setLoading(true);
      try {
        const res = await v2AuthFetch('/api/v2/r/quality-certificates', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': crypto.randomUUID(),
          },
          body: JSON.stringify({
            certificate_no: `COA-${Date.now().toString().slice(-8)}`,
            source_type: 'QUALITY_INSPECTION',
            source_id: params.inspection_id,
            issued_on: toKstDateString(),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          const msg = typeof data.error === 'string' ? data.error : data.error?.message || '성적서 발행 실패';
          throw new Error(msg);
        }
        const row = data.coa ?? (data.id ? data : null);
        const issuedCoa = row ? normalizeCoaRow(row as Record<string, unknown>, params) : null;
        if (issuedCoa) {
          setCoa(issuedCoa);
        }
        return issuedCoa;
      } finally {
        setLoading(false);
      }
    },
    []
  );

  return {
    coa,
    isOpen,
    loading,
    open,
    close,
    getByInspection,
    issue,
    setCoa,
  };
}
