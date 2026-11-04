'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';
import { WithholdingRow } from '@/lib/hr/withholding/types';
import { formatWon } from './formatters';

interface WithholdingDetailModalProps {
  row: WithholdingRow | null;
  isOpen: boolean;
  onClose: () => void;
}

export default function WithholdingDetailModal({ row, isOpen, onClose }: WithholdingDetailModalProps) {
  const { t } = useLanguage();

  if (!isOpen || !row) return null;

  return (
    <ModalPortal>
      <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="bg-white rounded-lg shadow-xl w-full max-w-2xl p-6 max-h-[85vh] overflow-y-auto text-xs">
          <div className="flex justify-between items-center mb-4 pb-3 border-b border-slate-200">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                [{row.code}] {t(row.name)} {t('소득자 세부 내역')}
              </h2>
              <p className="text-slate-500 mt-0.5">
                {t('해당 소득구분으로 집계된 대상자')} {row.people}{t('명의 지급 및 원천징수 명세입니다.')}
              </p>
            </div>
            <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600 text-lg">✕</button>
          </div>

          <div className="overflow-x-auto border rounded border-slate-200 mb-4">
            <table className="w-full text-left text-slate-600">
              <thead className="bg-slate-50 text-slate-700 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2.5">{t('성명')}</th>
                  <th className="px-3 py-2.5 text-right">{t('총지급액')}</th>
                  <th className="px-3 py-2.5 text-right">{t('소득세')}</th>
                  <th className="px-3 py-2.5 text-right">{t('지방소득세')}</th>
                  <th className="px-3 py-2.5">{t('지급일')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {row.details && row.details.length > 0 ? (
                  row.details.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50">
                      <td className="px-3 py-2 font-medium text-slate-900">{item.employee_name}</td>
                      <td className="px-3 py-2 text-right font-mono font-medium text-slate-800">{formatWon(item.gross_paid)}</td>
                      <td className="px-3 py-2 text-right font-mono text-slate-700">{formatWon(item.income_tax)}</td>
                      <td className="px-3 py-2 text-right font-mono text-slate-700">{formatWon(item.local_tax)}</td>
                      <td className="px-3 py-2 font-mono text-slate-500">{item.payday || '-'}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} className="text-center py-6 text-slate-400">{t('세부 소득자 내역이 없습니다.')}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end">
            <button type="button" onClick={onClose} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded font-medium">
              {t('닫기')}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
