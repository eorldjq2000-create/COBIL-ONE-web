import React from 'react';
import { RefreshCw, Printer, AlertCircle } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { type IssueItem, type ViewerFlags, pageOfIssues, issueRowActions, issueStateLabel, envBadge } from './issueState.logic';
import { carrierLabel, formatKstMdHm, type Contract } from '@/components/settings/parcel/carrierContract.logic';
import type { WaybillRecord } from '@/lib/logistics/waybill/waybill';
import { labelsFromIssues, printParcelLabels } from '@/lib/print/printParcelLabel';

interface IssueHistoryProps {
  status: 'loading' | 'ready' | 'error';
  issues: IssueItem[];
  waybills: WaybillRecord[];
  flags: ViewerFlags;
  contracts: Contract[];
  shipmentNo: string;
  onReload: () => Promise<void>;
  onResolve: (id: string) => Promise<void>;
  onCancelClick: (id: string) => void;
  onMarkFailedClick: (id: string) => void;
  onAckOrphanClick: (id: string) => void;
  onRefreshTracking: () => Promise<void>;
}

export function IssueHistory({
  status, issues, waybills, flags, contracts, shipmentNo, onReload,
  onResolve, onCancelClick, onMarkFailedClick, onAckOrphanClick, onRefreshTracking,
}: IssueHistoryProps) {
  const { t } = useLanguage();
  const sortedIssues = pageOfIssues(issues);
  const hasIssued = issues.some((i) => i.state === 'ISSUED');

  const handlePrintLabels = async () => {
    const labels = labelsFromIssues(issues, shipmentNo, contracts, t);
    if (labels.length > 0) await printParcelLabels(labels);
  };

  if (status === 'loading') {
    return (
      <div className="space-y-2 mt-4">
        <div className="h-10 bg-slate-100 dark:bg-slate-800 animate-pulse rounded-xl" />
        <div className="h-10 bg-slate-100 dark:bg-slate-800 animate-pulse rounded-xl" />
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="p-4 mt-4 text-center rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 text-xs text-rose-600 flex items-center justify-center gap-2">
        <AlertCircle className="w-4 h-4" />
        <span>{t('발행 기록을 불러오지 못했습니다')}</span>
        <button type="button" onClick={onReload} className="underline font-bold ml-1">{t('다시 시도')}</button>
      </div>
    );
  }

  return (
    <div className="mt-4 space-y-3">
      <div className="flex justify-between items-center">
        <span className="font-bold text-xs text-slate-800 dark:text-slate-200">{t('발행 기록')} ({issues.length})</span>
        <div className="flex items-center gap-1.5">
          {hasIssued && flags.canWarehouse && (
            <button type="button" onClick={handlePrintLabels} className="px-2 py-1 rounded-lg border border-neutral-300 dark:border-slate-700 hover:bg-neutral-100 dark:hover:bg-slate-800 font-semibold flex items-center gap-1 text-[11px]">
              <Printer className="w-3 h-3" />{t('라벨 인쇄')}
            </button>
          )}
          {flags.canWarehouse && (
            <button type="button" onClick={onRefreshTracking} className="px-2 py-1 rounded-lg border border-neutral-300 dark:border-slate-700 hover:bg-neutral-100 dark:hover:bg-slate-800 font-semibold flex items-center gap-1 text-[11px]">
              <RefreshCw className="w-3 h-3" />{t('지금 조회')}
            </button>
          )}
        </div>
      </div>

      {sortedIssues.length === 0 ? (
        <div className="p-6 text-center text-slate-400 text-xs bg-slate-50/50 dark:bg-slate-800/30 rounded-xl border border-dashed border-neutral-200 dark:border-slate-800">
          {t('아직 송장이 없습니다')}
        </div>
      ) : (
        <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5">
          {sortedIssues.map((item) => {
            const actions = issueRowActions(item, flags);
            const badge = envBadge(item.issue_env, t);
            const matchedWb = waybills.find((w) => w.tracking_number === item.tracking_number);
            return (
              <div key={item.issue_id} className="p-2.5 rounded-xl border border-neutral-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-bold text-slate-700 dark:text-slate-300">{carrierLabel(item.carrier_code as any, t)}</span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                      {issueStateLabel(item, t)}
                    </span>
                    {badge && <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 text-[10px] font-bold">{badge}</span>}
                    <span className="font-mono font-semibold text-slate-900 dark:text-white">{item.tracking_number || '-'}</span>
                  </div>
                  <div className="text-[11px] text-slate-400 flex items-center gap-2">
                    <span>{formatKstMdHm(item.created_at)}</span>
                    {matchedWb?.status_text && <span>· {matchedWb.status_text}</span>}
                    {matchedWb?.checked_at && <span>· {t('마지막 조회 {시각}').replace('{시각}', formatKstMdHm(new Date(matchedWb.checked_at).getTime()))}</span>}
                  </div>
                </div>

                {actions.length > 0 && (
                  <div className="flex items-center gap-1 flex-wrap self-end sm:self-center">
                    {actions.includes('resolve') && (
                      <button type="button" onClick={() => onResolve(item.issue_id)} className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 font-semibold text-[11px]">
                        {t('결과 확인')}
                      </button>
                    )}
                    {actions.includes('cancel') && (
                      <button type="button" onClick={() => onCancelClick(item.issue_id)} className="px-2 py-1 rounded bg-rose-50 text-rose-600 hover:bg-rose-100 font-semibold text-[11px]">
                        {t('발행 취소')}
                      </button>
                    )}
                    {actions.includes('refresh') && (
                      <button type="button" onClick={onRefreshTracking} className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 font-semibold text-[11px]">
                        {t('지금 조회')}
                      </button>
                    )}
                    {actions.includes('label') && (
                      <button type="button" onClick={handlePrintLabels} className="px-2 py-1 rounded bg-indigo-50 text-indigo-600 hover:bg-indigo-100 font-semibold text-[11px]">
                        {t('라벨 인쇄')}
                      </button>
                    )}
                    {actions.includes('markFailed') && (
                      <button type="button" onClick={() => onMarkFailedClick(item.issue_id)} className="px-2 py-1 rounded bg-amber-50 text-amber-700 hover:bg-amber-100 font-semibold text-[11px]">
                        {t('실패로 처리')}
                      </button>
                    )}
                    {actions.includes('ackOrphan') && (
                      <button type="button" onClick={() => onAckOrphanClick(item.issue_id)} className="px-2 py-1 rounded bg-slate-100 text-slate-700 hover:bg-slate-200 font-semibold text-[11px]">
                        {t('확인 종결')}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
