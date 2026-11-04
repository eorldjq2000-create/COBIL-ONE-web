'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';
import { Printer, X } from 'lucide-react';
import type { PortalDeliveryNoteView } from '@/lib/portal/client/types';

interface Props {
  note: PortalDeliveryNoteView | null;
  isOpen: boolean;
  onClose: () => void;
}

export function DeliveryNoteModal({ note, isOpen, onClose }: Props) {
  const { t } = useLanguage();

  if (!isOpen || !note) return null;

  const handlePrint = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm print:p-0 print:bg-white">
        <div className="bg-white dark:bg-neutral-900 rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-neutral-200 dark:border-neutral-800 print:border-none print:shadow-none print:max-h-full">
          {/* Header */}
          <div className="flex items-center justify-between p-5 border-b border-neutral-200 dark:border-neutral-800 print:hidden">
            <h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">
              {t('거래명세서')}
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrint}
                className="px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 flex items-center gap-1.5 transition-colors"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{t('인쇄 및 PDF')}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('닫기')}
                className="p-1.5 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Printable Document Body */}
          <div className="p-6 overflow-y-auto space-y-6 text-sm text-neutral-800 dark:text-neutral-200 print:text-black print:p-0">
            <div className="flex justify-between items-start border-b pb-4">
              <div>
                <h1 className="text-2xl font-bold tracking-tight">{t('거래명세서')}</h1>
                <p className="text-xs text-neutral-500 mt-1">
                  <span>{t('출하번호')}</span>: {note.shipment_no}
                </p>
                <p className="text-xs text-neutral-500">
                  <span>{t('출하일자')}</span>: {note.shipped_at || '-'}
                </p>
              </div>
              <div className="text-right">
                <span className="text-xs text-neutral-500">{t('공급받는자')}</span>
                <p className="font-bold text-base mt-0.5">{note.client.client_name}</p>
              </div>
            </div>

            {/* Seller profile info */}
            <div className="p-3 bg-neutral-50 dark:bg-neutral-800/50 rounded-lg text-xs space-y-1 print:bg-transparent">
              <div className="font-semibold text-neutral-900 dark:text-neutral-100">{note.seller.company_name}</div>
              {note.seller.biz_no && (
                <div><span>{t('사업자등록번호')}</span>: {note.seller.biz_no}</div>
              )}
              {note.seller.address && (
                <div><span>{t('사업장 주소')}</span>: {note.seller.address}</div>
              )}
            </div>

            {/* Item Table */}
            <div className="border border-neutral-200 dark:border-neutral-800 rounded-lg overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-neutral-100 dark:bg-neutral-800 font-semibold border-b">
                  <tr>
                    <th className="py-2.5 px-3">{t('품목명')}</th>
                    <th className="py-2.5 px-3">{t('규격')}</th>
                    <th className="py-2.5 px-3 text-right">{t('수량')}</th>
                    <th className="py-2.5 px-3 text-right">{t('단가')}</th>
                    <th className="py-2.5 px-3 text-right">{t('공급가액')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                  {note.items.map((it, idx) => (
                    <tr key={idx}>
                      <td className="py-2 px-3 font-medium">{it.item_name}</td>
                      <td className="py-2 px-3 text-neutral-500">{it.spec || '-'}</td>
                      <td className="py-2 px-3 text-right">{Intl.NumberFormat('ko-KR').format(it.qty)}</td>
                      <td className="py-2 px-3 text-right">{Intl.NumberFormat('ko-KR').format(it.unit_price)}</td>
                      <td className="py-2 px-3 text-right font-medium">{Intl.NumberFormat('ko-KR').format(it.amount)} {t('원')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Total */}
            <div className="flex justify-between items-center p-3 bg-neutral-100 dark:bg-neutral-800/80 rounded-lg font-bold text-sm">
              <span>{t('총 합계금액')}</span>
              <span className="text-base text-blue-600 dark:text-blue-400">
                {Intl.NumberFormat('ko-KR').format(note.total_amount)} {t('원')}
              </span>
            </div>
          </div>

          {/* Footer */}
          <div className="p-4 border-t border-neutral-200 dark:border-neutral-800 flex justify-end print:hidden">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              {t('닫기')}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
