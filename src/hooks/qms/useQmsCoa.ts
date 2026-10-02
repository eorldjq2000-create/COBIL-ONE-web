'use client';

import { useState, useCallback } from 'react';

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
        const queryUrl = `/api/qms/coa?inspection_id=${encodeURIComponent(inspectionId)}`;
        const res = await fetch(queryUrl);
        if (res.status === 404) {
          return null;
        }
        if (!res.ok) {
          throw new Error('성적서 조회 실패');
        }
        const data = await res.json();
        return (data.coa as QmsCoaData) || null;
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
        const res = await fetch('/api/qms/coa', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(params),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || '성적서 발행 실패');
        }
        const issuedCoa = (data.coa as QmsCoaData) || null;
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
