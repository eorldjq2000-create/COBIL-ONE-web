'use client';

import { useEffect, useState } from 'react';
import { v2Fetch } from '@/lib/v2/client';

export interface QmsOptionRow {
  id: string;
  code?: string;
  sku?: string;
  name?: string;
  revision?: string;
  lot_no?: string;
  document_no?: string;
  order_no?: string;
}

export function useV2SelectOptions(enabled: boolean, resourcePath: string): QmsOptionRow[] {
  const [rows, setRows] = useState<QmsOptionRow[]>([]);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    v2Fetch<{ rows?: QmsOptionRow[] }>(resourcePath)
      .then((res) => { if (active) setRows(Array.isArray(res?.rows) ? res.rows : []); })
      .catch(() => { if (active) setRows([]); });
    return () => { active = false; };
  }, [enabled, resourcePath]);
  return rows;
}
