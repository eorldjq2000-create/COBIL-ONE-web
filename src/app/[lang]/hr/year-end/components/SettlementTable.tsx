'use client';

import React, { useState } from 'react';
import { AlertTriangle, CheckCircle, FileText, Settings, ShieldCheck, X } from 'lucide-react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { YearEndSettlementItem } from '@/hooks/hr/useYearEnd';
import {
  formatSettlementType,
  sortWarnings,
  getWarningInfo,
  formatPeriodLabel,
} from './yearEndView.logic';

interface SettlementTableProps {
  readonly items: YearEndSettlementItem[];
  readonly onOpenDeduction: (item: YearEndSettlementItem) => void;
  readonly onOpenReceipt: (uid: string) => void;
  readonly onConfirm: (uid: string, acknowledgeUnverified: boolean) => Promise<boolean>;
}

export default function SettlementTable({
  items,
  onOpenDeduction,
  onOpenReceipt,
  onConfirm,
}: SettlementTableProps) {
  const { t, formatCurrency } = useLanguage();
  const [confirmTarget, setConfirmTarget] = useState<YearEndSettlementItem | null>(null);
  const [ackChecked, setAckChecked] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleConfirmSubmit = async () => {
    if (!confirmTarget) return;
    setIsSubmitting(true);
    const ok = await onConfirm(confirmTarget.uid, ackChecked);
    setIsSubmitting(false);
    if (ok) {
      setConfirmTarget(null);
      setAckChecked(false);
    }
  };

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="bg-neutral-50 dark:bg-neutral-950/60 border-b border-neutral-200 dark:border-neutral-800 text-neutral-400 font-bold">
              <th className="py-3 px-4">{t('직원명')}</th>
              <th className="py-3 px-4 text-right">{t('총급여액')}</th>
              <th className="py-3 px-4 text-right">{t('결정세액')}</th>
              <th className="py-3 px-4 text-right">{t('기납부세액')}</th>
              <th className="py-3 px-4 text-right">{t('차감징수세액 (구분 문구)')}</th>
              <th className="py-3 px-4">{t('상태 및 경고')}</th>
              <th className="py-3 px-4 text-center">{t('관리 작업')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {items.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-12 text-center text-neutral-400">
                  {t('정산 내역이 없습니다. 상단 [정산 실행] 버튼을 눌러 연간 급여를 집계하세요.')}
                </td>
              </tr>
            ) : (
              items.map((item) => {
                const sType = formatSettlementType(item.computed.settlement);
                const period = formatPeriodLabel(item.monthsCount, item.months);
                const sortedWarns = sortWarnings(item.warnings);
                const gross = item.annual.gross ?? item.annual.taxablePay ?? 0;
                const determined = item.computed.determinedTax + item.computed.determinedLocalTax;
                const paid = item.computed.paidTax ?? item.annual.paidTax ?? item.annual.incomeTaxPaid ?? 0;

                return (
                  <tr key={item.uid} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/30">
                    <td className="py-3 px-4 font-bold text-neutral-900 dark:text-neutral-100">
                      <div>{item.employee_name}</div>
                      <div className="text-[11px] text-neutral-400 font-normal">{period.label}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-medium">{formatCurrency(gross)}</td>
                    <td className="py-3 px-4 text-right font-medium">{formatCurrency(determined)}</td>
                    <td className="py-3 px-4 text-right font-medium">{formatCurrency(paid)}</td>
                    <td className="py-3 px-4 text-right font-bold">
                      <span className={sType.type === 'ADDITIONAL' ? 'text-rose-600 dark:text-rose-400' : sType.type === 'REFUND' ? 'text-emerald-600 dark:text-emerald-400' : 'text-neutral-500'}>
                        {sType.displayText}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${item.state === 'CONFIRMED' ? 'bg-emerald-500/10 text-emerald-600 border border-emerald-500/20' : 'bg-amber-500/10 text-amber-600 border border-amber-500/20'}`}>
                          {item.state === 'CONFIRMED' ? t('확정') : t('미확정')}
                        </span>
                        {sortedWarns.map((w) => {
                          const wInfo = getWarningInfo(w);
                          return (
                            <span key={w} title={wInfo.description} className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${wInfo.variant === 'danger' ? 'bg-rose-500/10 text-rose-600 border border-rose-500/20' : wInfo.variant === 'warning' ? 'bg-amber-500/10 text-amber-600 border border-amber-500/20' : 'bg-blue-500/10 text-blue-600 border border-blue-500/20'}`}>
                              {wInfo.label}
                            </span>
                          );
                        })}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        <button type="button" onClick={() => onOpenDeduction(item)} disabled={item.state === 'CONFIRMED'} className="px-2.5 py-1 text-xs border border-neutral-200 dark:border-neutral-800 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 font-bold disabled:opacity-40 flex items-center gap-1">
                          <Settings className="w-3.5 h-3.5" />
                          {t('공제입력')}
                        </button>
                        <button type="button" onClick={() => onOpenReceipt(item.uid)} className="px-2.5 py-1 text-xs bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 rounded-lg font-bold flex items-center gap-1">
                          <FileText className="w-3.5 h-3.5" />
                          {t('영수증')}
                        </button>
                        {item.state !== 'CONFIRMED' && (
                          <button type="button" onClick={() => { setConfirmTarget(item); setAckChecked(false); }} className="px-2.5 py-1 text-xs bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold flex items-center gap-1">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            {t('확정')}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {confirmTarget && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <div className="w-full max-w-md bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-2xl space-y-4">
              <div className="flex items-center justify-between border-b pb-3 dark:border-neutral-800">
                <h3 className="font-bold text-sm text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-emerald-600" />
                  {confirmTarget.employee_name} {t('직원 연말정산 확정')}
                </h3>
                <button type="button" onClick={() => setConfirmTarget(null)} className="p-1 text-neutral-400 hover:text-neutral-600">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-xs text-amber-700 dark:text-amber-400 space-y-1.5">
                <div className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4" />
                  {t('세무사 검증 전 참고용 안내 (법정 고지)')}
                </div>
                <p>{t('현재 세액표는 개발자 초안(2026.1-draft) 버전으로 세무사 최종 검증 전 상태입니다.')}</p>
              </div>

              <label className="flex items-start gap-2.5 p-3 border border-neutral-200 dark:border-neutral-800 rounded-xl cursor-pointer hover:bg-neutral-50 dark:hover:bg-neutral-950">
                <input
                  type="checkbox"
                  checked={ackChecked}
                  onChange={(e) => setAckChecked(e.target.checked)}
                  className="mt-0.5 rounded border-neutral-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span className="text-xs text-neutral-700 dark:text-neutral-300 font-medium">
                  {t('[필수] 세무사 검증 전 참고용 초안임을 확인하였으며, 정산 결과를 확정합니다.')}
                </span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button type="button" onClick={() => setConfirmTarget(null)} className="px-4 py-2 border rounded-xl text-xs font-bold hover:bg-neutral-100">
                  {t('취소')}
                </button>
                <button
                  type="button"
                  disabled={!ackChecked || isSubmitting}
                  onClick={handleConfirmSubmit}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold disabled:opacity-50 flex items-center gap-1.5"
                >
                  <CheckCircle className="w-4 h-4" />
                  {isSubmitting ? t('확정 중...') : t('최종 확정하기')}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
