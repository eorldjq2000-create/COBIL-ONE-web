'use client';

import React, { useState } from 'react';
import { Check, X, RefreshCw, AlertCircle } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';
import { useBranchIsolation } from './useBranchIsolation';
import {
  checklistRows,
  canEnable,
  type CompanyWideStaffMember,
} from './branchIsolationSection.logic';

export default function BranchIsolationSection() {
  const { t } = useLanguage();
  const { enabled, checklist, loading, error, fetchChecklist, setEnabled } = useBranchIsolation();
  const [confirmed, setConfirmed] = useState(false);
  const [showStaffList, setShowStaffList] = useState(false);
  const [conflictNotice, setConflictNotice] = useState(false);
  const [pendingAction, setPendingAction] = useState<'enable' | 'disable' | null>(null);

  const { rows, topResiduals } = checklistRows(checklist);
  const [residualRow, orphanRow, staffRow] = rows;
  const isReadyToEnable = canEnable(checklist, confirmed);

  const handleConfirmAction = async () => {
    const action = pendingAction;
    setPendingAction(null);
    if (action === 'enable') {
      const res = await setEnabled(true, checklist?.hqListVersion);
      if (res.conflict) {
        setConfirmed(false);
        setConflictNotice(true);
      } else {
        setConflictNotice(false);
      }
    } else if (action === 'disable') {
      await setEnabled(false);
      setConflictNotice(false);
    }
  };

  const getReason = (r: string) => {
    switch (r) {
      case 'HQ': return t('본사 소속');
      case 'ROLE': return t('관리자');
      case 'RANK': return t('이사 이상');
      case 'ALL_BRANCHES': return t('전 지점 권한');
      case 'EXTRA_BRANCHES': return t('추가 열람 지점');
      default: return r;
    }
  };

  return (
    <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">{t('지점별 데이터 분리')}</h3>
        <span className={`px-2 py-0.5 text-xs font-medium rounded-full ${enabled ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-400' : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400'}`}>
          {enabled ? t('켜짐') : t('꺼짐')}
        </span>
      </div>

      {conflictNotice && (
        <div className="flex items-center gap-2 p-3 text-xs rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{t('점검 결과가 바뀌었습니다. 다시 확인해 주세요.')}</span>
        </div>
      )}

      {error ? (
        <div className="flex items-center justify-between p-3 text-xs rounded-lg bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300">
          <span>{t('점검을 불러오지 못했습니다.')}</span>
          <button type="button" onClick={fetchChecklist} className="font-medium underline">{t('다시 시도')}</button>
        </div>
      ) : enabled ? (
        <div className="space-y-4">
          <p className="text-xs text-zinc-600 dark:text-zinc-400">{t("지점 직원은 자기 지점과 '공통' 문서만 보고 있습니다.")}</p>
          <div className="flex justify-end">
            <button type="button" disabled={loading} onClick={() => setPendingAction('disable')} className="px-4 py-2 text-xs font-medium rounded-lg border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 disabled:opacity-50">
              {t('끄기')}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="text-xs text-zinc-600 dark:text-zinc-400 space-y-1">
            <p>{t("켜면 지점 직원은 자기 지점과 '공통' 문서만 봅니다.")}</p>
            <p>{t('본사·이사 이상·전 지점 열람 권한자는 그대로 전부 봅니다.')}</p>
          </div>

          <div className="rounded-lg border border-zinc-100 dark:border-zinc-800/80 bg-zinc-50/60 dark:bg-zinc-800/30 p-4 space-y-3">
            <div className="flex items-center justify-between pb-1 border-b border-zinc-200/60 dark:border-zinc-700/60">
              <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">{t('켜기 전 점검')}</span>
              <button type="button" disabled={loading} onClick={fetchChecklist} className="flex items-center gap-1 text-xs text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 disabled:opacity-50">
                <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                {t('다시 점검')}
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-start gap-2">
                {residualRow.ok ? <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" /> : <X className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />}
                <div>
                  <div className="font-medium text-zinc-800 dark:text-zinc-200">
                    {t('지점 표시가 없는 기존 문서')} {residualRow.count.toLocaleString('ko-KR')}{t('건')}
                  </div>
                  {!residualRow.ok && (
                    <div className="mt-1 text-zinc-500 dark:text-zinc-400 space-y-0.5">
                      {topResiduals.length > 0 && (
                        <p>{topResiduals.map((r) => `${r.name} ${r.count.toLocaleString('ko-KR')}`).join(' · ')} ({t('상위 3종')})</p>
                      )}
                      <p className="text-amber-600 dark:text-amber-400">→ {t('데이터 정리 작업이 끝나야 켤 수 있습니다.')}</p>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                {orphanRow.ok ? <Check className="w-4 h-4 text-emerald-600 shrink-0" /> : <X className="w-4 h-4 text-red-500 shrink-0" />}
                <div className="font-medium text-zinc-800 dark:text-zinc-200">
                  {t('지점 장부에 없는 지점 이름')} {orphanRow.count.toLocaleString('ko-KR')}{t('건')}
                </div>
              </div>

              <div className="pt-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="rounded border-zinc-300 text-zinc-900" />
                    <span className="font-medium text-zinc-800 dark:text-zinc-200">
                      {t('전 지점 문서를 보는 직원')} {staffRow.count.toLocaleString('ko-KR')}
                      {confirmed ? t('명(본사 소속·이사 이상·관리자·전 지점 권한·추가 열람 지점)을 확인했습니다') : t('명(본사 소속·이사 이상·관리자·전 지점 권한·추가 열람 지점)')}
                    </span>
                  </label>
                  <button type="button" onClick={() => setShowStaffList(!showStaffList)} className="text-zinc-500 hover:text-zinc-700 shrink-0 underline text-[11px]">
                    {showStaffList ? t('명단 닫기') : t('명단 보기')}
                  </button>
                </div>
                {showStaffList && (
                  <div className="mt-2 p-2.5 rounded bg-zinc-100/80 dark:bg-zinc-800/80 text-[11px] text-zinc-600 dark:text-zinc-300 max-h-36 overflow-y-auto leading-relaxed">
                    {checklist?.companyWideStaff && checklist.companyWideStaff.length > 0 ? (
                      checklist.companyWideStaff.map((s: CompanyWideStaffMember) => `${s.name}${s.rank ? ` ${s.rank}` : ''}(${s.reasons.map((r) => getReason(r)).join(', ')})`).join(' · ')
                    ) : (
                      <span>{t('해당하는 직원이 없습니다.')}</span>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button type="button" disabled={!isReadyToEnable || loading} onClick={() => setPendingAction('enable')} className="px-4 py-2 text-xs font-medium rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:bg-zinc-800 disabled:opacity-40 disabled:cursor-not-allowed">
              {t('켜기')}
            </button>
          </div>
        </div>
      )}

      {pendingAction && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
            <div className="w-full max-w-sm rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 shadow-xl space-y-4">
              <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{t('지점별 데이터 분리')}</h4>
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                {pendingAction === 'enable' ? t('켜면 지점 직원 화면이 새로고침됩니다. 켤까요?') : t('끄면 모든 직원이 전 지점 문서를 봅니다.')}
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setPendingAction(null)} className="px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100">
                  {t('취소')}
                </button>
                <button type="button" disabled={loading} onClick={handleConfirmAction} className={`px-3 py-1.5 text-xs font-medium rounded-lg ${pendingAction === 'enable' ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900' : 'bg-red-600 text-white hover:bg-red-700'} disabled:opacity-50`}>
                  {pendingAction === 'enable' ? t('켜기') : t('끄기')}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
