import { useState, useCallback, useEffect } from 'react';
import { toast } from 'sonner';
import { loadExcelJsEngine } from '@/lib/excel/excelEngine';
import { downloadWorkbook } from '@/lib/excel/downloadWorkbook';
import { logPiiDownload } from '@/lib/audit/accessBeacon';

export interface YearEndSettlementItem {
  year: number;
  uid: string;
  employee_name: string;
  state: 'DRAFT' | 'CONFIRMED';
  verified: boolean;
  warnings?: string[];
  annual: Record<string, number | undefined>;
  computed: {
    determinedTax: number;
    determinedLocalTax: number;
    settlement: number;
    [key: string]: unknown;
  };
  confirmed_at?: string;
  months?: string[];
  monthsCount?: number;
}

export function useYearEnd(initialYear: number = 2026) {
  const [year, setYear] = useState<number>(initialYear);
  const [settlements, setSettlements] = useState<YearEndSettlementItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [activeItem, setActiveItem] = useState<YearEndSettlementItem | null>(null);
  const [deductionModalOpen, setDeductionModalOpen] = useState<boolean>(false);
  const [receiptModalOpen, setReceiptModalOpen] = useState<boolean>(false);
  const [receiptData, setReceiptData] = useState<any | null>(null);
  const [isReceiptLoading, setIsReceiptLoading] = useState<boolean>(false);

  const loadSettlements = useCallback(async (targetYear: number = year) => {
    setIsLoading(true);
    try {
      const res = await fetch(`/api/hr/year-end/settlements?year=${targetYear}`);
      const data = await res.json();
      if (!res.ok || data.error) {
        toast.error(data.error || '정산 내역을 불러오지 못했습니다.');
        setSettlements([]);
      } else {
        setSettlements(data.items || []);
      }
    } catch {
      toast.error('정산 내역 조회 중 네트워크 오류가 발생했습니다.');
    } finally {
      setIsLoading(false);
    }
  }, [year]);

  useEffect(() => { loadSettlements(year); }, [year, loadSettlements]);

  const runSettlement = useCallback(async () => {
    setIsRunning(true);
    try {
      const res = await fetch('/api/hr/year-end/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ year }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        toast.error(data.error || '연말정산 실행에 실패했습니다.');
      } else {
        toast.success(`연말정산 집계 완료: ${data.processedCount ?? 0}건 처리됨`);
        await loadSettlements(year);
      }
    } catch {
      toast.error('연말정산 실행 중 네트워크 오류가 발생했습니다.');
    } finally {
      setIsRunning(false);
    }
  }, [year, loadSettlements]);

  const saveDeductions = useCallback(async (
    uid: string,
    inputs: { dependents_count: number; children_8_20: number }
  ) => {
    try {
      const res = await fetch('/api/hr/year-end/inputs', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ year, uid, ...inputs }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        toast.error(data.error || '공제 정보 저장 실패');
        return false;
      }
      toast.success('공제 정보 저장 완료. 다시 정산을 실행해주세요.');
      setDeductionModalOpen(false);
      return true;
    } catch {
      toast.error('공제 정보 저장 중 오류가 발생했습니다.');
      return false;
    }
  }, [year]);

  const confirmSettlementAction = useCallback(async (
    uid: string,
    acknowledgeUnverified: boolean
  ) => {
    try {
      const res = await fetch('/api/hr/year-end/settlements', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ year, uid, state: 'CONFIRMED', acknowledgeUnverified }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        toast.error(data.error || '정산 확정에 실패했습니다.');
        return false;
      }
      toast.success('연말정산이 확정되었습니다.');
      await loadSettlements(year);
      return true;
    } catch {
      toast.error('정산 확정 처리 중 오류가 발생했습니다.');
      return false;
    }
  }, [year, loadSettlements]);

  const openReceiptModal = useCallback(async (uid: string) => {
    setReceiptModalOpen(true);
    setIsReceiptLoading(true);
    setReceiptData(null);
    try {
      const res = await fetch(`/api/hr/year-end/documents?year=${year}&kind=receipt&uid=${uid}`);
      const data = await res.json();
      if (!res.ok || data.error) {
        toast.error(data.error || '영수증 조회 실패');
      } else {
        setReceiptData(data.receipt);
      }
    } catch {
      toast.error('영수증 조회 중 네트워크 오류가 발생했습니다.');
    } finally {
      setIsReceiptLoading(false);
    }
  }, [year]);

  const exportStatementExcel = useCallback(async () => {
    setIsExporting(true);
    try {
      const res = await fetch(`/api/hr/year-end/documents?year=${year}&kind=statement`);
      const data = await res.json();
      const st = data?.statement;
      if (!res.ok || data.error || !st?.allRows?.length) {
        toast.error(data.error || '내보낼 지급명세서 데이터가 없습니다.');
        return;
      }
      const targetUids = st.allRows.map((r: any) => r.uid).filter(Boolean).slice(0, 50);
      if (!(await logPiiDownload('dl.withholding', { ids: targetUids, count: st.allRows.length }))) return;

      const ExcelJS = await loadExcelJsEngine('excel-load-year-end');
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet(`지급명세서_${year}`);
      const headers = ['연번', '성명', '주민등록번호', '근무월수', '지급총액', '비과세', '과세소득', '보험료', '소득세', '지방소득세', '차감세액'];
      const rows = st.allRows.map((r: any) => [
        r.index, r.employee_name, '', r.period_label, r.gross_pay, r.non_taxable, r.taxable_pay, r.insurance_total, r.income_tax, r.local_tax, r.net_settlement
      ]);
      ws.addRows([headers, ...rows]);
      await downloadWorkbook(wb, `근로소득_지급명세서_${year}.xlsx`);
      toast.success('지급명세서 엑셀이 다운로드되었습니다.');
    } catch {
      toast.error('지급명세서 엑셀 내보내기 중 오류가 발생했습니다.');
    } finally {
      setIsExporting(false);
    }
  }, [year]);

  return {
    year, setYear, settlements, isLoading, isRunning, isExporting, activeItem,
    setActiveItem, deductionModalOpen, setDeductionModalOpen, receiptModalOpen,
    setReceiptModalOpen, receiptData, isReceiptLoading, loadSettlements,
    runSettlement, saveDeductions, confirmSettlementAction, openReceiptModal,
    exportStatementExcel,
  };
}
