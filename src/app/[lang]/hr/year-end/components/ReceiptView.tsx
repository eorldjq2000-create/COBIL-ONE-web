'use client';

import React from 'react';
import { X, Printer, AlertTriangle, Building, User } from 'lucide-react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { getUnverifiedDisclaimer } from './yearEndView.logic';

interface ReceiptViewProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly receipt: any | null;
  readonly isLoading: boolean;
}

export default function ReceiptView({
  isOpen,
  onClose,
  receipt,
  isLoading,
}: ReceiptViewProps) {
  const { t, formatCurrency } = useLanguage();

  if (!isOpen) return null;

  const handlePrint = () => {
    window.print();
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm print:p-0 print:bg-white print:static">
        <div className="w-full max-w-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] print:max-h-none print:border-none print:shadow-none print:w-full print:max-w-none">
          <div className="flex items-center justify-between p-4 border-b border-neutral-100 dark:border-neutral-800 print:hidden">
            <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
              {t('근로소득 원천징수영수증 미리보기')}
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrint}
                disabled={isLoading || !receipt}
                className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm"
              >
                <Printer className="w-4 h-4" />
                {t('영수증 인쇄')}
              </button>
              <button type="button" onClick={onClose} className="p-1.5 text-neutral-400 hover:text-neutral-600 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="p-6 overflow-y-auto space-y-4 text-xs font-sans print:p-8 print:overflow-visible">
            {isLoading ? (
              <div className="py-20 text-center text-neutral-400">{t('영수증 데이터를 불러오는 중입니다...')}</div>
            ) : !receipt ? (
              <div className="py-20 text-center text-neutral-400">{t('영수증 데이터가 없습니다.')}</div>
            ) : (
              <>
                <div className="text-center space-y-1 pb-3 border-b border-neutral-200 dark:border-neutral-800">
                  <span className="text-[10px] text-neutral-400 block">
                    {t('소득세법 시행규칙 [별지 제24호서식(1)] 약식 서식')}
                  </span>
                  <h1 className="text-lg font-black tracking-tight text-neutral-900 dark:text-neutral-100">
                    {t('근로소득 원천징수영수증 / 근로소득 지급명세서')}
                  </h1>
                  <span className="text-xs font-bold text-blue-600 dark:text-blue-400">
                    ({receipt.year} {t('년도 귀속')})
                  </span>
                </div>

                {!receipt.verified && (
                  <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-700 dark:text-amber-400 flex items-center justify-center gap-1.5 text-xs font-bold text-center">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{getUnverifiedDisclaimer()} (layoutVerified: false)</span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3 p-3 bg-neutral-50 dark:bg-neutral-950/60 border rounded-xl">
                  <div className="space-y-1">
                    <span className="font-bold flex items-center gap-1 text-neutral-500">
                      <Building className="w-3.5 h-3.5" />
                      {t('징수의무자 (회사)')}
                    </span>
                    <div>{t('회사명')}: <span className="font-semibold">{receipt.company_name || '-'}</span></div>
                    <div>{t('사업자등록번호')}: <span className="font-semibold">{receipt.business_reg_no || '-'}</span></div>
                  </div>
                  <div className="space-y-1">
                    <span className="font-bold flex items-center gap-1 text-neutral-500">
                      <User className="w-3.5 h-3.5" />
                      {t('소득자 (근로자)')}
                    </span>
                    <div>{t('성명')}: <span className="font-semibold">{receipt.employee_name}</span></div>
                    <div>{t('주민등록번호')}: <span className="text-neutral-400 font-mono">[{t('공란 — 제출 직전 수기 기입')}]</span></div>
                    <div>{t('근무기간')}: <span className="font-semibold">{receipt.periodLabel}</span></div>
                  </div>
                </div>

                <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-neutral-100 dark:bg-neutral-800 font-bold text-neutral-700 dark:text-neutral-300">
                      <tr>
                        <th className="py-2 px-3 text-left">{t('정산 및 세액 산출 항목')}</th>
                        <th className="py-2 px-3 text-right">{t('금액 (원)')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                      {receipt.fields.map((f: any) => (
                        <tr key={f.key} className={f.category === 'settlement' ? 'bg-blue-50/50 dark:bg-blue-950/20 font-bold' : ''}>
                          <td className="py-1.5 px-3">{f.label}</td>
                          <td className="py-1.5 px-3 text-right font-medium">
                            {typeof f.value === 'number' ? formatCurrency(f.value) : f.formatted}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="text-[11px] text-neutral-400 pt-2 text-center">
                  {t('본 영수증은 소득세법에 따라 원천징수의무자가 발급하는 근로소득 원천징수 내역서입니다.')}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
