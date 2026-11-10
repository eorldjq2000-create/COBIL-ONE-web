'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { v2Fetch } from '@/lib/v2/client';
import { useV2List } from '@/hooks/v2/useV2List';
import { formatKrw, formatVarianceKrw } from './costFormatters';

interface CostRunSummary {
  id: string; document_no: string; status: string;
  total_actual_cost_krw: string; total_standard_cost_krw: string; total_variance_krw: string;
}

interface CostComponentRow {
  id: string; item_id: string | null; component_type: string; amount_krw: string;
  standard_amount_krw?: string; variance_amount_krw?: string;
}

const formatAmount = (val?: string | null, variance = false): string => {
  if (typeof val !== 'string' || !/^-?\d+$/.test(val)) return '-';
  try {
    const amount = BigInt(val);
    return variance ? formatVarianceKrw(amount) : formatKrw(amount);
  } catch {
    return '-';
  }
};

export function MonthlyActualTab() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const companyId = appUser?.company_code || undefined;
  const { data: rawItems } = useV2List<{ id: string; name: string }>('items');
  const items = (rawItems || []) as Array<{ id: string; name: string }>;
  const itemMap = new Map(items.map((i) => [i.id, i.name]));

  const [month, setMonth] = useState<string>('2026-10');
  const [runHead, setRunHead] = useState<CostRunSummary | null>(null);
  const [components, setComponents] = useState<CostComponentRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [executing, setExecuting] = useState(false);
  const idemRef = useRef<{ sig: string; key: string } | null>(null);

  const tRef = useRef(t);
  tRef.current = t;

  const fetchRun = useCallback(async (targetMonth: string) => {
    setLoading(true);
    setError(null);
    try {
      const list = await v2Fetch<{ rows: CostRunSummary[] }>(`/api/v2/engines/costing?month=${targetMonth}`, { companyId });
      if (!list.rows || list.rows.length === 0) {
        setRunHead(null);
        setComponents([]);
        return;
      }
      const first = list.rows[0];
      const detail = await v2Fetch<{ run: CostRunSummary; components: CostComponentRow[] }>(`/api/v2/engines/costing/${first.id}`, { companyId });
      setRunHead(detail.run);
      setComponents(detail.components || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : tRef.current('원가 계산 결과 조회 실패'));
      setRunHead(null);
      setComponents([]);
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    fetchRun(month);
  }, [month, fetchRun]);

  const handleExecute = async () => {
    setExecuting(true);
    try {
      const method = 'POST', path = '/api/v2/engines/costing/run', body = JSON.stringify({ month });
      const sig = JSON.stringify([method, path, body]);
      if (!idemRef.current || idemRef.current.sig !== sig) {
        idemRef.current = { sig, key: crypto.randomUUID() };
      }
      await v2Fetch(path, {
        method, companyId, body,
        headers: { 'Idempotency-Key': idemRef.current.key },
      });
      idemRef.current = null;
      toast.success(t('월 실제원가 계산이 완료되었습니다.'));
      await fetchRun(month);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('원가 계산 중 오류가 발생했습니다.');
      toast.error(msg);
    } finally {
      setExecuting(false);
    }
  };

  const handleExcelExport = () => {
    toast.info(t('원가 엑셀 내보내기는 파일 API 연동 준비 중입니다.'));
  };

  const totalActual = formatAmount(runHead?.total_actual_cost_krw);
  const totalStandard = formatAmount(runHead?.total_standard_cost_krw);
  const totalVariance = formatAmount(runHead?.total_variance_krw, true);
  const invalidAmounts = runHead && [totalActual, totalStandard, totalVariance,
    ...components.flatMap(c => [formatAmount(c.amount_krw), formatAmount(c.standard_amount_krw), formatAmount(c.variance_amount_krw, true)]),
  ].includes('-');

  return (
    <div className="space-y-4">
      {(error || invalidAmounts) && (
        <div role="alert" data-testid="costing-fetch-error" className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-lg text-xs text-rose-600 dark:text-rose-400">
          {error || t('금액 데이터 오류: "-"로 표시된 값을 확인하세요.')}
        </div>
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)}
            className="rounded-lg border px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800" />
          <button type="button" onClick={handleExecute} disabled={executing}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50">
            {executing ? t('계산 중...') : t('계산')}
          </button>
          {runHead && (
            <>
              <button
                type="button"
                onClick={handleExcelExport}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {t('엑셀 내보내기')}
              </button>
              <span
                data-testid="cost-run-status"
                className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
              >
                {runHead.status}
              </span>
            </>
          )}
        </div>
      </div>

      {loading ? (
        <div className="p-8 text-center text-sm text-slate-500">{t('데이터를 불러오는 중입니다...')}</div>
      ) : !runHead ? (
        <div className="rounded-xl border bg-white p-8 text-center text-sm text-slate-500 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          {t('해당 월의 원가 실행 기록이 없습니다. [계산] 버튼을 눌러 실행하세요.')}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full text-left text-sm">
            <thead className="border-b bg-slate-50 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">{t('문서번호')}</th>
                <th className="px-4 py-3">{t('원가요소')}</th>
                <th className="px-4 py-3">{t('제품')}</th>
                <th className="px-4 py-3 text-right">{t('실제금액')}</th>
                <th className="px-4 py-3 text-right">{t('표준금액')}</th>
                <th className="px-4 py-3 text-right">{t('차이')}</th>
              </tr>
            </thead>
            <tbody>
              {components.map((c) => (
                <tr key={c.id} className="border-b transition-colors hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50">
                  <td className="px-4 py-3 font-mono text-xs">{runHead.document_no}</td>
                  <td className="px-4 py-3 font-medium">{c.component_type}</td>
                  <td className="px-4 py-3">{c.item_id ? (itemMap.get(c.item_id) || c.item_id) : '-'}</td>
                  <td className="px-4 py-3 text-right">{formatAmount(c.amount_krw)}</td>
                  <td className="px-4 py-3 text-right">{formatAmount(c.standard_amount_krw)}</td>
                  <td className={`px-4 py-3 text-right font-semibold ${formatAmount(c.variance_amount_krw, true).startsWith('+') ? 'text-rose-600' : 'text-emerald-600'}`}>
                    {formatAmount(c.variance_amount_krw, true)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t bg-slate-50 font-bold dark:border-slate-800 dark:bg-slate-800/50">
              <tr>
                <td colSpan={3} className="px-4 py-3">{t('합계')}</td>
                <td className="px-4 py-3 text-right">{totalActual}</td>
                <td className="px-4 py-3 text-right">{totalStandard}</td>
                <td className={`px-4 py-3 text-right ${totalVariance.startsWith('+') ? 'text-rose-600' : 'text-emerald-600'}`}>{totalVariance}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
