import { useState, useCallback } from 'react';
import { exportQmsReportExcel, type QmsReportExcelInput } from './qmsReportExcel';

export function useQmsReportDownload() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<QmsReportExcelInput | null>(null);

  const fetchReport = useCallback(async (from: string, to: string): Promise<QmsReportExcelInput | null> => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/qms/report?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);
      if (!res.ok) {
        const errJson = await res.json().catch(() => null);
        const msg = (errJson && errJson.error) || '품질 보고서 조회에 실패했습니다.';
        setError(msg);
        return null;
      }
      const data: QmsReportExcelInput = await res.json();
      setReport(data);
      return data;
    } catch {
      const fallbackMsg = '품질 보고서 조회 중 통신 오류가 발생했습니다.';
      setError(fallbackMsg);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  const downloadExcel = useCallback(async () => {
    if (!report) return;
    await exportQmsReportExcel(report);
  }, [report]);

  return {
    loading,
    error,
    report,
    fetchReport,
    downloadExcel,
  };
}
