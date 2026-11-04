"use client";

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useSeverance } from '@/hooks/hr/useSeverance';
import ModalPortal from '@/components/common/ModalPortal';
import { Calculator, AlertTriangle, ShieldAlert, CheckCircle2, FileText, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

const fmt = (n: number) => new Intl.NumberFormat('ko-KR').format(n);

export default function SeverancePanel() {
  const { t } = useLanguage();
  const { data, loading, error, isForbidden, submitting, createProvisionEntry } = useSeverance();
  const [modalOpen, setModalOpen] = useState(false);
  const [customAmount, setCustomAmount] = useState(0);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  if (loading) return (
    <div className="p-6 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 flex items-center justify-center gap-2">
      <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
      <span className="text-sm text-neutral-500">{t('퇴직금 추계 데이터를 불러오는 중...')}</span>
    </div>
  );

  if (isForbidden) return (
    <div className="p-6 bg-amber-50 dark:bg-amber-950/20 rounded-2xl border border-amber-200 text-amber-800 flex items-center gap-3">
      <ShieldAlert className="w-6 h-6 shrink-0 text-amber-600" />
      <div>
        <h3 className="font-bold text-sm">{t('퇴직충당금 접근 안내')}</h3>
        <p className="text-xs text-amber-700 dark:text-amber-300 mt-0.5">
          {t('퇴직충당금 접근 권한이 없거나 HR 모듈 구독이 필요합니다.')}
        </p>
      </div>
    </div>
  );

  if (error || !data) return (
    <div className="p-6 bg-red-50 dark:bg-red-950/20 rounded-2xl border border-red-200 text-red-700 text-sm">
      {error || t('데이터를 불러올 수 없습니다.')}
    </div>
  );

  const handleOpenModal = () => { setCustomAmount(data.total_severance_estimated); setModalOpen(true); };

  const handleConfirmProvision = async () => {
    if (customAmount <= 0) return;
    const res = await createProvisionEntry(customAmount);
    if (res.success && res.journal_entry_id) {
      setToastMessage(`${t('퇴직충당금 전표가 등록되었습니다')} (${t('전표번호')}: ${res.journal_entry_id})`);
      setModalOpen(false);
      setTimeout(() => setToastMessage(null), 6000);
    } else {
      toast.error(res.error || t('전표 생성에 실패했습니다'));
    }
  };

  return (
    <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 p-6 space-y-6 shadow-xs">
      {toastMessage && (
        <div className={
          "p-4 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 rounded-xl flex items-center gap-2 text-sm font-semibold text-emerald-800"
        }>
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-100 dark:border-neutral-800">
        <div>
          <div className="flex items-center gap-2">
            <Calculator className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h2 className="text-lg font-bold text-neutral-900 dark:text-white">{t('퇴직금 추계 및 충당금 전표')}</h2>
          </div>
          <p className="text-xs text-neutral-500 mt-1">
            {t('기준일')}: {data.base_date} ({t('급여 기준 근사치(기본급×3)이며 실제 최근 3개월 임금과 다를 수 있음')})
          </p>
        </div>

        <button type="button" onClick={handleOpenModal}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shrink-0">
          <FileText className="w-4 h-4" />
          {t('퇴직충당금 전표 만들기')}
        </button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl border border-neutral-100 dark:border-neutral-800">
          <span className="text-xs text-neutral-500">{t('총 임직원')}</span>
          <p className="text-xl font-bold text-neutral-900 dark:text-white mt-1">{data.total_staff_count} {t('명')}</p>
        </div>
        <div className="p-4 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl border border-neutral-100 dark:border-neutral-800">
          <span className="text-xs text-neutral-500">{t('퇴직금 대상자(1년 이상)')}</span>
          <p className="text-xl font-bold text-blue-600 dark:text-blue-400 mt-1">{data.eligible_staff_count} {t('명')}</p>
        </div>
        <div className="p-4 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl border border-neutral-100 dark:border-neutral-800 col-span-2">
          <span className="text-xs text-neutral-500">{t('총 퇴직금 추계 합계액')}</span>
          <p className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1">{fmt(data.total_severance_estimated)} {t('원')}</p>
        </div>
      </div>

      {data.join_date_missing_count > 0 && (
        <div className="p-3.5 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 rounded-xl text-xs text-amber-800 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold">{t('입사일 미등록 직원')} ({data.join_date_missing_count}{t('명')}): </span>
            <span>{data.missing_join_date_staff.map((s) => `${s.staff_name}(${s.department})`).join(', ')}</span>
          </div>
        </div>
      )}

      <div className="overflow-x-auto border border-neutral-200 dark:border-neutral-800 rounded-xl">
        <table className="w-full text-xs text-left">
          <thead className="bg-neutral-50 dark:bg-neutral-800 text-neutral-600 font-semibold border-b border-neutral-200">
            <tr>
              <th className="py-2.5 px-3">{t('이름')}</th> <th className="py-2.5 px-3">{t('부서')}</th>
              <th className="py-2.5 px-3">{t('입사일')}</th> <th className="py-2.5 px-3 text-right">{t('근속일수')}</th>
              <th className="py-2.5 px-3 text-center">{t('대상 여부')}</th> <th className="py-2.5 px-3 text-right">{t('추계액')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {data.staff_list.map((staff) => (
              <tr key={staff.staff_id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/40">
                <td className="py-2 px-3 font-medium text-neutral-900 dark:text-white">{staff.staff_name}</td>
                <td className="py-2 px-3 text-neutral-500">{staff.department}</td>
                <td className="py-2 px-3 text-neutral-500">{staff.join_date || '-'}</td>
                <td className="py-2 px-3 text-right text-neutral-700 dark:text-neutral-300">{staff.service_days} {t('일')}</td>
                <td className="py-2 px-3 text-center">
                  <span className={`px-2 py-0.5 rounded-full font-bold ${
                    staff.is_eligible ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40' : 'bg-neutral-100 text-neutral-500'
                  }`}>
                    {staff.is_eligible ? t('대상') : t('제외')}
                  </span>
                </td>
                <td className="py-2 px-3 text-right font-semibold text-neutral-900 dark:text-white">
                  {fmt(staff.severance_pay)} {t('원')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl max-w-md w-full p-6 space-y-4 border border-neutral-200 shadow-xl">
              <h3 className="text-base font-bold text-neutral-900 dark:text-white">{t('퇴직급여충당부채 전표 생성')}</h3>
              <p className="text-xs text-neutral-500">
                {t('확인 시 회계 일반전표(차변: 806 퇴직급여, 대변: 295 퇴직급여충당부채)로 자동 기안됩니다.')}
              </p>
              <div>
                <label className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">{t('설정 충당금액')}</label>
                <input type="number" value={customAmount} onChange={(e) => setCustomAmount(Number(e.target.value))}
                  className="w-full mt-1.5 px-3 py-2 text-sm border rounded-xl dark:bg-neutral-800 text-neutral-900 font-bold" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold text-neutral-600 hover:bg-neutral-100 rounded-xl">
                  {t('취소')}
                </button>
                <button type="button" onClick={handleConfirmProvision} disabled={submitting || customAmount <= 0}
                  className="px-4 py-2 text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white rounded-xl disabled:opacity-50 flex items-center gap-1.5">
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {t('전표 생성 확인')}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
