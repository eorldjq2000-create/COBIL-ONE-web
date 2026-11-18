import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { toast } from "sonner";
import { PurchaseOrder, POItem } from "@/hooks/usePurchaseOrders";
import { buildUnreceivedRows, buildUnreceivedRowsFromV2, UnreceivedRow } from "./unreceivedReport";
import { loadExcelJsEngine } from "@/lib/excel/excelEngine";
import { downloadWorkbook } from "@/lib/excel/downloadWorkbook";
import { useLanguage } from "@/contexts/LanguageContext";
import { v2AuthFetch } from '@/lib/v2/authFetch';

export interface SupplierSummary {
  supplier_name: string;
  remaining_sum: number;
  count: number;
}

export function useUnreceivedReport(
  orders?: PurchaseOrder[],
  getPOItems?: (orderId: string) => Promise<POItem[]>,
  enabled: boolean = true
) {
  const { t } = useLanguage();
  const tRef = useRef(t);
  tRef.current = t;
  const [loading, setLoading] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [rows, setRows] = useState<UnreceivedRow[]>([]);

  const fetchReport = useCallback(async () => {
    if (!orders || orders.length === 0 || !getPOItems) {
      setLoading(true);
      try {
        const poRes = await v2AuthFetch("/api/v2/r/purchase-orders?limit=100");
        if (!poRes.ok) { setRows([]); return; }
        const poData = await poRes.json();
        const v2Orders = Array.isArray(poData.rows) ? poData.rows : [];
        const linesRes = await v2AuthFetch("/api/v2/r/purchase-order-lines?limit=200");
        const linesData = linesRes.ok ? await linesRes.json() : { rows: [] };
        const v2Lines = Array.isArray(linesData.rows) ? linesData.rows : [];
        setRows(buildUnreceivedRowsFromV2(v2Orders, v2Lines));
      } catch (err) {
        console.error("Failed to build unreceived report via v2:", err);
        setRows([]);
      } finally {
        setLoading(false);
      }
      return;
    }

    const targets = orders.filter(
      (po) => po.status === "APPROVED" || po.status === "PENDING_INBOUND"
    );

    if (targets.length === 0) {
      setRows([]);
      return;
    }

    let sliceOrders = targets;
    if (targets.length > 200) {
      toast.info(tRef.current('미입고 대상 발주가 200건을 넘어 최근 200건만 조회합니다.'));
      sliceOrders = targets.slice(0, 200);
    }

    setLoading(true);
    try {
      const itemsByOrderId: Record<string, POItem[]> = {};
      const chunkSize = 5;

      for (let i = 0; i < sliceOrders.length; i += chunkSize) {
        const chunk = sliceOrders.slice(i, i + chunkSize);
        const chunkResults = await Promise.all(
          chunk.map(async (po) => {
            try {
              const itms = await getPOItems(po.id);
              return { id: po.id, items: itms };
            } catch (err) {
              console.error(`Failed to load items for PO ${po.id}:`, err);
              return { id: po.id, items: [] };
            }
          })
        );
        for (const res of chunkResults) {
          itemsByOrderId[res.id] = res.items;
        }
      }

      const generatedRows = buildUnreceivedRows(sliceOrders, itemsByOrderId);
      setRows(generatedRows);
    } catch (err) {
      console.error("Failed to build unreceived report:", err);
      toast.error(tRef.current('미입고 보고서 생성 실패'));
    } finally {
      setLoading(false);
    }
  }, [orders, getPOItems]);

  useEffect(() => {
    if (enabled) {
      fetchReport();
    }
  }, [enabled, fetchReport]);

  const supplierSummaries = useMemo<SupplierSummary[]>(() => {
    const map = new Map<string, { remaining_sum: number; count: number }>();
    for (const r of rows) {
      const prev = map.get(r.supplier_name) || { remaining_sum: 0, count: 0 };
      map.set(r.supplier_name, {
        remaining_sum: prev.remaining_sum + r.remaining,
        count: prev.count + 1,
      });
    }
    return Array.from(map.entries()).map(([supplier_name, data]) => ({
      supplier_name,
      remaining_sum: data.remaining_sum,
      count: data.count,
    }));
  }, [rows]);

  const exportToExcel = useCallback(async () => {
    if (rows.length === 0) {
      toast.error(tRef.current('다운로드할 미입고 데이터가 없습니다.'));
      return;
    }
    setIsExporting(true);
    try {
      const ExcelJS = await loadExcelJsEngine("unreceived-excel");
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet(tRef.current('미입고현황'));

      worksheet.columns = [
        { header: tRef.current('발주번호'), key: "po_number", width: 18 },
        { header: tRef.current('공급업체'), key: "supplier_name", width: 22 },
        { header: tRef.current('요청일'), key: "request_date", width: 14 },
        { header: tRef.current('품목명'), key: "item_name", width: 26 },
        { header: tRef.current('SKU'), key: "sku_code", width: 16 },
        { header: tRef.current('발주수량'), key: "ordered", width: 12 },
        { header: tRef.current('입고수량'), key: "received", width: 12 },
        { header: tRef.current('미입고 잔량'), key: "remaining", width: 14 },
      ];

      for (const r of rows) {
        worksheet.addRow({
          po_number: r.po_number,
          supplier_name: r.supplier_name,
          request_date: r.request_date,
          item_name: r.item_name,
          sku_code: r.sku_code,
          ordered: r.ordered,
          received: r.received,
          remaining: r.remaining,
        });
      }

      const now = new Date();
      const kst = new Date(now.getTime() + (9 * 60 + now.getTimezoneOffset()) * 60000);
      const yyyy = kst.getFullYear();
      const mm = String(kst.getMonth() + 1).padStart(2, "0");
      const dd = String(kst.getDate()).padStart(2, "0");
      const fileName = `미입고현황_${yyyy}-${mm}-${dd}.xlsx`;

      await downloadWorkbook(workbook, fileName);
      toast.success(tRef.current('엑셀 다운로드가 완료되었습니다.'));
    } catch (err) {
      console.error("Excel export error:", err);
      toast.error(tRef.current('엑셀 다운로드에 실패했습니다.'));
    } finally {
      setIsExporting(false);
    }
  }, [rows]);

  return {
    rows,
    loading,
    isExporting,
    supplierSummaries,
    exportToExcel,
    refresh: fetchReport,
  };
}
