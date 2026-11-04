'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import WithholdingHeader from '@/components/hr/withholding/WithholdingHeader';
import UnconfirmedWarning from '@/components/hr/withholding/UnconfirmedWarning';
import SnapshotDiffWarning from '@/components/hr/withholding/SnapshotDiffWarning';
import WithholdingTable from '@/components/hr/withholding/WithholdingTable';
import WithholdingDetailModal from '@/components/hr/withholding/WithholdingDetailModal';
import {
  UnconfirmedPayrollItem,
  WithholdingDiff,
  WithholdingRow,
  WithholdingSummary,
} from '@/lib/hr/withholding/types';

function getCurrentYearMonth(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export default function WithholdingPage() {
  const { t } = useLanguage();
  const [yearMonth, setYearMonth] = useState(getCurrentYearMonth);
  const [summary, setSummary] = useState<WithholdingSummary | null>(null);
  const [diff, setDiff] = useState<WithholdingDiff | null>(null);
  const [unconfirmedPayrolls, setUnconfirmedPayrolls] = useState<UnconfirmedPayrollItem[]>([]);
  const [isConfirmed, setIsConfirmed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);
  const [selectedRow, setSelectedRow] = useState<WithholdingRow | null>(null);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch(`/api/hr/withholding/${yearMonth}`);
      const data = await res.json();
      if (data.success) {
        setSummary(data.live_summary || null);
        setDiff(data.diff || null);
        setUnconfirmedPayrolls(data.unconfirmed_payrolls || []);
        setIsConfirmed(Boolean(data.is_confirmed));
      }
    } catch (err) {
      console.error('[WITHHOLDING_PAGE] fetch error:', err);
    } finally {
      setLoading(false);
    }
  }, [yearMonth]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleFinalize = async () => {
    if (unconfirmedPayrolls.length > 0) {
      alert(t('지급 확정되지 않은 급여가 존재하여 신고 자료를 확정할 수 없습니다.'));
      return;
    }
    setActionBusy(true);
    try {
      const res = await fetch(`/api/hr/withholding/${yearMonth}/finalize`, {
        method: 'POST',
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        alert(err.error || t('원천세 신고 자료 확정 중 오류가 발생했습니다.'));
        return;
      }
      await fetchData();
    } finally {
      setActionBusy(false);
    }
  };

  const handleExport = (format: 'xlsx' | 'csv') => {
    window.location.href = `/api/hr/withholding/${yearMonth}/export?format=${format}`;
  };

  return (
    <div className="container mx-auto px-4 py-6 max-w-7xl">
      <WithholdingHeader
        yearMonth={yearMonth}
        onMonthChange={setYearMonth}
        isConfirmed={isConfirmed}
        hasUnconfirmedPayrolls={unconfirmedPayrolls.length > 0}
        onFinalize={handleFinalize}
        onExport={handleExport}
        loading={loading}
        actionBusy={actionBusy}
      />

      <UnconfirmedWarning unconfirmedList={unconfirmedPayrolls} />

      <SnapshotDiffWarning diff={diff} />

      <WithholdingTable
        summary={summary}
        loading={loading}
        onSelectRow={setSelectedRow}
      />

      <WithholdingDetailModal
        row={selectedRow}
        isOpen={!!selectedRow}
        onClose={() => setSelectedRow(null)}
      />
    </div>
  );
}
