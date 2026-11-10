"use client";

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useApiClient } from '@/lib/apiClient';
import { toast } from 'sonner';
import { loadExcelJsEngine } from '@/lib/excel/excelEngine';
import {
  parseShadowTrackerWorksheet,
  reconcileShadowTracker,
  ShadowTrackerComparisonResult,
  ErpComparisonItem,
} from '@/lib/excel/shadowTrackerParser';

export interface ErpProcessItem extends ErpComparisonItem {
  processId: string;
  order_number?: string;
  item_code?: string;
  item_name?: string;
  quantity: number;
  worker: string;
  status: string;
  date: string;
}

export function useShadowTracker() {
  const { appUser } = useAuth();
  const apiFetch = useApiClient();
  const [erpDb, setErpDb] = useState<ErpProcessItem[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [matchResult, setMatchResult] = useState<ShadowTrackerComparisonResult | null>(null);
  const [skippedRowCount, setSkippedRowCount] = useState<number>(0);

  const fetchProductionOrders = useCallback(async () => {
    if (!appUser?.company_code) return;

    try {
      const res = await apiFetch('/api/v2/r/production-orders?limit=100', {
        headers: {
          'x-company-id': appUser.company_code,
        },
      });

      if (!res.ok) {
        throw new Error('생산 오더 목록을 불러오지 못했습니다.');
      }

      const data = await res.json();
      const rows = data.rows || [];

      const docs: ErpProcessItem[] = rows.map((d: any) => {
        const orderNum =
          d.document_no ||
          d.order_number ||
          d.work_order ||
          `PRD-${(d.id || '').substring(0, 5)}`;
        const itemCode =
          d.product_code || d.item_code || d.canonical_code || d.item_id || '';
        const itemName =
          d.product_name || d.item_name || d.bom_name || d.document_no || '';
        const qty = Number(
          d.planned_quantity || d.quantity || d.target_qty || d.actual_qty || 0
        );

        return {
          processId: orderNum,
          order_number: orderNum,
          item_code: itemCode,
          item_name: itemName,
          quantity: qty,
          worker: d.worker || d.creator_name || d.created_by || '작업자',
          status: d.status || 'IN_PROGRESS',
          date: d.due_date
            ? String(d.due_date).split('T')[0]
            : d.planned_date || new Date().toISOString().split('T')[0],
        };
      });

      setErpDb(docs);
    } catch (err: any) {
      console.error('Shadow tracker ERP db sync error:', err);
    }
  }, [appUser?.company_code, apiFetch]);

  useEffect(() => {
    fetchProductionOrders();
  }, [fetchProductionOrders]);

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    try {
      const arrayBuffer = await file.arrayBuffer();
      const ExcelJS = await loadExcelJsEngine('excel-load-shadow-tracker');
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(arrayBuffer);
      const worksheet = workbook.worksheets[0];

      if (!worksheet) {
        toast.error('엑셀 워크시트를 찾을 수 없습니다.');
        setIsUploading(false);
        return;
      }

      const { rows, skippedRowNumbers } = parseShadowTrackerWorksheet(worksheet);
      setSkippedRowCount(skippedRowNumbers.length);

      const comparison = reconcileShadowTracker(erpDb, rows);
      setMatchResult(comparison);
    } catch (err: any) {
      console.error('Shadow tracker excel parse error:', err);
      toast.error(err.message || '엑셀 파일 분석 중 오류가 발생했습니다.');
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  return {
    erpDb,
    isUploading,
    matchResult,
    skippedRowCount,
    handleExcelUpload,
    refresh: fetchProductionOrders,
  };
}
