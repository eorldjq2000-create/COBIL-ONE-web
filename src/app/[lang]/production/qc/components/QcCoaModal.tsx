'use client';

import React, { useRef } from 'react';
import { Download, Printer } from 'lucide-react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { exportElementToPdf } from '@/lib/pdf/exportElementToPdf';
import DocumentCompanyHeader from '@/components/documents/DocumentCompanyHeader';
import type { QmsCoaData } from '@/hooks/qms/useQmsCoa';

interface QcCoaModalProps {
  coa: QmsCoaData | null;
  onClose: () => void;
}

const MODAL_OVERLAY_CLASS =
  'fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs';
const MODAL_CONTAINER_CLASS =
  'bg-white dark:bg-neutral-950 text-gray-900 dark:text-neutral-100 border border-gray-200 dark:border-neutral-800 w-full max-w-2xl rounded-2xl p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto';

export function QcCoaModal({ coa, onClose }: QcCoaModalProps) {
  const { t } = useLanguage();
  const printRef = useRef<HTMLDivElement>(null);

  if (!coa) return null;

  const handlePrint = () => {
    window.print();
  };

  const handlePdfExport = async () => {
    if (!printRef.current) return;
    const coaNum = coa.coa_number || 'COA';
    await exportElementToPdf(printRef.current, `성적서_${coaNum}`);
  };

  const testItems = Array.isArray(coa.test_items) ? coa.test_items : [];

  return (
    <ModalPortal>
      <div className={MODAL_OVERLAY_CLASS}>
        <div className={MODAL_CONTAINER_CLASS}>
          <div ref={printRef} className="doc-print space-y-5">
            <DocumentCompanyHeader layout="banner" showSeal={true} />
            <div className="flex justify-between items-center border-b pb-4">
              <div>
                <h2 className="text-xl font-black tracking-tight text-gray-900 dark:text-neutral-100">
                  CERTIFICATE OF ANALYSIS (COA)
                </h2>
                <p className="text-xs text-gray-500 dark:text-neutral-400">
                  {t('품질 보증 테스트 검사 성적서')}
                </p>
              </div>
              <div className="flex items-center gap-2 print:hidden">
                <button
                  type="button"
                  onClick={handlePdfExport}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl flex items-center gap-1 shadow-sm"
                >
                  <Download className="w-3.5 h-3.5" />
                  {t('PDF 저장')}
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="px-3 py-1.5 bg-gray-600 hover:bg-gray-700 text-white font-bold text-xs rounded-xl flex items-center gap-1 shadow-sm"
                >
                  <Printer className="w-3.5 h-3.5" />
                  {t('인쇄')}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs bg-gray-50 p-4 rounded-xl border border-gray-100">
              <div>
                <span className="font-bold text-gray-500 dark:text-neutral-400">{t('성적서 번호')}:</span> {coa.coa_number || '-'}
              </div>
              <div>
                <span className="font-bold text-gray-500 dark:text-neutral-400">{t('품목명')}:</span> {coa.item_name || coa.item_code || '-'}
              </div>
              <div>
                <span className="font-bold text-gray-500 dark:text-neutral-400">{t('LOT 번호')}:</span> {coa.lot_number || '-'}
              </div>
              <div>
                <span className="font-bold text-gray-500 dark:text-neutral-400">{t('고객사')}:</span> {coa.customer_name || '-'}
              </div>
              <div>
                <span className="font-bold text-gray-500 dark:text-neutral-400">{t('발행자')}:</span> {coa.issued_by_name || '-'}
              </div>
              <div>
                <span className="font-bold text-gray-500 dark:text-neutral-400">{t('발행일')}:</span>{' '}
                {coa.issued_at ? new Date(coa.issued_at).toLocaleDateString(undefined, { timeZone: 'Asia/Seoul' }) : '-'}
              </div>
            </div>

            <div className="border rounded-xl p-4 bg-white dark:bg-neutral-950 space-y-3 text-xs">
              <div className="font-bold text-gray-700 dark:text-neutral-300 border-b pb-2 flex justify-between items-center">
                <span>{t('품질 검사 세부 결과')}</span>
                <span className="text-[11px] font-semibold text-gray-500 dark:text-neutral-400">
                  {t('최종 판정')}:{' '}
                  <span
                    className={
                      coa.final_judgment === 'PASS'
                        ? 'text-emerald-600 font-extrabold'
                        : 'text-rose-600 font-extrabold'
                    }
                  >
                    {coa.final_judgment || 'PASS'}
                  </span>
                </span>
              </div>

              {testItems.length === 0 ? (
                <div className="text-center py-4 text-gray-400 font-medium">
                  {t('검사 항목 없음')}
                </div>
              ) : (
                <table className="w-full text-left text-xs border border-gray-100 rounded-lg overflow-hidden">
                  <thead className="bg-gray-100 text-gray-600 dark:text-neutral-400 font-bold">
                    <tr>
                      <th className="p-2">{t('항목')}</th>
                      <th className="p-2">{t('기준')}</th>
                      <th className="p-2">{t('측정값')}</th>
                      <th className="p-2 text-right">{t('판정')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {testItems.map((item, idx) => (
                      <tr key={idx} className="hover:bg-gray-50">
                        <td className="p-2 font-medium">{item.item_name || '-'}</td>
                        <td className="p-2 text-gray-600 dark:text-neutral-400">{item.specification || '-'}</td>
                        <td className="p-2 font-mono">{item.result || '-'}</td>
                        <td className="p-2 text-right">
                          <span
                            className={
                              item.judgment === 'PASS'
                                ? 'text-emerald-600 font-bold'
                                : 'text-rose-600 font-bold'
                            }
                          >
                            {item.judgment || 'PASS'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="text-[11px] text-gray-400 text-center border-t pt-3">
              {t('본 성적서는 COBIL-ONE MES 품질 검증 시스템을 통해 전자 인증되었습니다.')}
            </div>
          </div>

          <div className="flex justify-end print:hidden">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-gray-600 dark:text-neutral-400 bg-gray-100 rounded-xl hover:bg-gray-200 transition"
            >
              {t('닫기')}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
