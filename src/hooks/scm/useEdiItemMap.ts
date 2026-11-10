'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { v2Fetch } from '@/lib/v2/client';
import { useAuth } from '@/contexts/AuthContext';
import { fetchMasterData, type Item } from '@/hooks/masterItems/masterItemsFetcher';
import type { EdiItemMapEntry, ImportPreviewResult } from '@/components/SCM/edi/ediItemMap.logic';

export type { ImportPreviewResult };

export function useEdiItemMap(partnerId: string) {
  const isMounted = useRef(true);
  const { appUser } = useAuth();
  const companyId = (appUser as any)?.company_id || (appUser as any)?.companyId || appUser?.company_code || '';

  const [items, setItems] = useState<Item[]>([]);
  const [itemMap, setItemMap] = useState<EdiItemMapEntry[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isActionLoading, setIsActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [previewResult, setPreviewResult] = useState<ImportPreviewResult | null>(null);
  const [previewFile, setPreviewFile] = useState<File | null>(null);
  const [isImporting, setIsImporting] = useState(false);

  useEffect(() => {
    isMounted.current = true;
    return () => { isMounted.current = false; };
  }, []);

  const reload = useCallback(async () => {
    if (!partnerId) return;
    if (isMounted.current) setIsLoading(true);
    setError(null);
    try {
      const data = await v2Fetch<{ rows?: any[]; item_map?: any[] }>(
        `/api/v2/r/edi-item-maps?edi_partner_id=${encodeURIComponent(partnerId)}&limit=200`,
        { method: 'GET', companyId }
      );
      if (isMounted.current) {
        const rows = Array.isArray(data?.rows) ? data.rows : (Array.isArray(data?.item_map) ? data.item_map : []);
        setItemMap(rows.map((r: any) => ({
          partner_sku: r.partner_item_code || r.partner_sku || '',
          item_id: r.item_id || '',
          sku_code: r.sku_code,
          item_name: r.item_name,
          uom: r.uom || 'EA',
          active: r.active !== undefined ? r.active : (!r.valid_to || new Date(r.valid_to) >= new Date()),
          updated_at: r.created_at ? new Date(r.created_at).getTime() : undefined,
        })));
      }
    } catch {
      if (isMounted.current) setError('INTERNAL_ERROR');
    } finally {
      if (isMounted.current) setIsLoading(false);
    }
  }, [partnerId, companyId]);

  useEffect(() => {
    if (companyId) {
      fetchMasterData(companyId)
        .then((res) => { if (isMounted.current) setItems(res.items || []); })
        .catch(() => { if (isMounted.current) setError('MASTER_DATA_LOAD_FAILED'); });
    }
  }, [companyId]);

  useEffect(() => { reload(); }, [reload]);

  // items가 로드되면 itemMap의 품목코드/품목명 보강
  useEffect(() => {
    if (items.length === 0 || itemMap.length === 0) return;
    const itemLookup = new Map(items.map((it) => [it.id, it]));
    setItemMap((prev) =>
      prev.map((row) => {
        const matched = itemLookup.get(row.item_id);
        if (!matched || (row.sku_code && row.item_name)) return row;
        return {
          ...row,
          sku_code: row.sku_code || matched.sku_code,
          item_name: row.item_name || matched.item_name,
          uom: row.uom || matched.unit || 'EA',
        };
      })
    );
  }, [items]);

  // T-S의 품번 매핑 쓰기 엔드포인트 배포 전까지 읽기 전용 제한 (EDI_ITEM_MAP_WRITE_ENDPOINT_REQUIRED)
  const saveLine = useCallback(
    async (_sku: string, _input: { item_id: string; uom?: string; active?: boolean }) => {
      if (isMounted.current) setIsActionLoading(true);
      try {
        return { ok: false, error: 'EDI_ITEM_MAP_WRITE_ENDPOINT_REQUIRED' };
      } finally {
        if (isMounted.current) setIsActionLoading(false);
      }
    },
    []
  );

  const deleteLine = useCallback(
    async (_sku: string) => {
      if (isMounted.current) setIsActionLoading(true);
      try {
        return { ok: false, error: 'EDI_ITEM_MAP_WRITE_ENDPOINT_REQUIRED' };
      } finally {
        if (isMounted.current) setIsActionLoading(false);
      }
    },
    []
  );

  const previewImport = useCallback(
    async (_file: File) => {
      setIsImporting(true);
      try {
        return { ok: false, error: 'EDI_ITEM_MAP_WRITE_ENDPOINT_REQUIRED' };
      } finally {
        if (isMounted.current) setIsImporting(false);
      }
    },
    []
  );

  const commitImport = useCallback(async () => {
    setIsImporting(true);
    try {
      return { ok: false, error: 'EDI_ITEM_MAP_WRITE_ENDPOINT_REQUIRED' };
    } finally {
      if (isMounted.current) setIsImporting(false);
    }
  }, []);

  const resetImport = useCallback(() => {
    setPreviewResult(null);
    setPreviewFile(null);
  }, []);

  return {
    items, itemMap, isLoading, isActionLoading, error, reload,
    saveLine, deleteLine, previewResult, previewFile, isImporting,
    previewImport, commitImport, resetImport,
  };
}
