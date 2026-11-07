import { useState, useCallback } from 'react';
import { exportQmsReportExcel, type QmsReportExcelInput } from './qmsReportExcel';

export interface QmsReportResponse extends QmsReportExcelInput {
  branch_scope?: 'ALL' | string[];
  unrecorded?: {
    inspections: number;
    ncrs: number;
    capas: number;
  };
}

export function useQmsReportDownload() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<QmsReportResponse | null>(null);

  const fetchReport = useCallback(
    async (_from: string, _to: string, _branches?: string[]): Promise<QmsReportResponse | null> => {
      setLoading(true);
      setError(null);
      try {
        // v2 파일/보고서 API 지원 준비 중
        setError('품질 보고서 엑셀 내보내기는 v2 파일 연동 후 지원될 예정입니다. (준비 중)');
        return null;
      } finally {
        setLoading(false);
      }
    },
    []
  );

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
