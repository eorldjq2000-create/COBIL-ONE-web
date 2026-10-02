"use client";

import React, { useRef, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Printer, Download, FileText } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { exportElementToPdf } from '@/lib/pdf/exportElementToPdf';
import DocumentCompanyHeader from '@/components/documents/DocumentCompanyHeader';

interface MaterialItem {
  name: string;
  required_qty: number;
  unit?: string;
}

interface WorkOrderPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: {
    id: string;
    product_name?: string;
    order_no?: string;
    planned_qty?: number;
    target_qty?: number;
    quantity?: number;
    planned_date?: string;
    due_date?: string;
    warehouse_name?: string;
    warehouse_id?: string;
    required_materials?: MaterialItem[];
  } | null;
  warehouseName?: string;
}

export default function WorkOrderPrintModal({
  isOpen,
  onClose,
  order,
  warehouseName,
}: WorkOrderPrintModalProps) {
  const { t } = useLanguage();
  const printRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!isOpen || !order || !mounted) return null;

  const planned = Number(order.planned_qty ?? order.target_qty ?? order.quantity ?? 0);
  const dueDate = order.due_date || order.planned_date || '-';
  const wh = warehouseName || order.warehouse_name || order.warehouse_id || '-';
  const materials = order.required_materials || [];
  const prodName = order.product_name || '제품';
  const shortId = order.id.slice(0, 6);

  const handlePrint = () => {
    window.print();
  };

  const handlePdfDownload = async () => {
    if (!printRef.current || isExporting) return;
    try {
      setIsExporting(true);
      const fileName = `작업지시서_${prodName}_${shortId}`;
      await exportElementToPdf(printRef.current, fileName);
    } catch (err) {
      console.error('PDF export error:', err);
    } finally {
      setIsExporting(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm print:p-0 print:bg-white">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl max-w-2xl w-full shadow-2xl border border-gray-200 overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between p-4 border-b border-gray-100 dark:border-neutral-800 print:hidden">
          <div className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-indigo-600" />
            <h3 className="font-bold text-gray-900 dark:text-gray-100 text-sm">{t('작업지시서 미리보기')}</h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              className="px-3 py-1.5 border rounded-lg text-xs font-bold flex items-center gap-1.5 text-gray-700 hover:bg-gray-50"
            >
              <Printer className="w-4 h-4" /> {t('인쇄')}
            </button>
            <button
              onClick={handlePdfDownload}
              disabled={isExporting}
              className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
            >
              <Download className="w-4 h-4" /> {isExporting ? t('저장 중...') : t('PDF 저장')}
            </button>
            <button onClick={onClose} className="p-1.5 text-gray-400 hover:text-gray-600 rounded-lg">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto p-6 bg-gray-50 dark:bg-neutral-950 flex-1 print:p-0 print:bg-white">
          <div
            ref={printRef}
            className="doc-print bg-white text-black p-8 rounded-xl shadow-sm border border-gray-200 mx-auto max-w-xl"
            style={{ fontFamily: 'Pretendard, -apple-system, BlinkMacSystemFont, system-ui, Roboto, sans-serif' }}
          >
            <DocumentCompanyHeader layout="banner" showSeal={true} className="mb-4" />
            <div className="text-center pb-4 mb-6 border-b-2 border-black">
              <h1 className="text-2xl font-black tracking-widest text-black mb-1">{t('작 업 지 시 서')}</h1>
              <p className="text-xs text-gray-500 font-medium">WORK ORDER / PRODUCTION ORDER</p>
            </div>

            <table className="w-full text-xs border-collapse border border-gray-300 mb-6">
              <tbody>
                <tr className="border-b border-gray-300">
                  <th className="w-24 bg-gray-100 p-2 text-left font-bold text-gray-700 border-r border-gray-300">{t('지시번호')}</th>
                  <td className="p-2 font-mono">{order.order_no || order.id}</td>
                  <th className="w-24 bg-gray-100 p-2 text-left font-bold text-gray-700 border-r border-l border-gray-300">{t('발령창고')}</th>
                  <td className="p-2">{wh}</td>
                </tr>
                <tr className="border-b border-gray-300">
                  <th className="bg-gray-100 p-2 text-left font-bold text-gray-700 border-r border-gray-300">{t('생산품목')}</th>
                  <td className="p-2 font-bold text-black">{prodName}</td>
                  <th className="bg-gray-100 p-2 text-left font-bold text-gray-700 border-r border-l border-gray-300">{t('계획수량')}</th>
                  <td className="p-2 font-bold text-black">{planned} {t('개')}</td>
                </tr>
                <tr>
                  <th className="bg-gray-100 p-2 text-left font-bold text-gray-700 border-r border-gray-300">{t('목표납기')}</th>
                  <td colSpan={3} className="p-2">{dueDate}</td>
                </tr>
              </tbody>
            </table>

            <div className="mb-6">
              <h2 className="text-xs font-bold text-black mb-2 flex items-center gap-1.5 border-l-4 border-indigo-600 pl-2">
                {t('소요 자재 내역')} (Bill of Materials)
              </h2>
              <table className="w-full text-xs border-collapse border border-gray-300">
                <thead>
                  <tr className="bg-gray-100 border-b border-gray-300">
                    <th className="p-2 text-left font-bold text-gray-700 border-r border-gray-300">#</th>
                    <th className="p-2 text-left font-bold text-gray-700 border-r border-gray-300">{t('자재명')}</th>
                    <th className="p-2 text-right font-bold text-gray-700 border-r border-gray-300">{t('소요량')}</th>
                    <th className="p-2 text-center font-bold text-gray-700">{t('단위')}</th>
                  </tr>
                </thead>
                <tbody>
                  {materials.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-3 text-center text-gray-400">{t('등록된 소요 자재 없음')}</td>
                    </tr>
                  ) : (
                    materials.map((m, idx) => (
                      <tr key={idx} className="border-b border-gray-200">
                        <td className="p-2 text-gray-400 border-r border-gray-200">{idx + 1}</td>
                        <td className="p-2 font-medium border-r border-gray-200">{m.name}</td>
                        <td className="p-2 text-right font-mono font-bold border-r border-gray-200">{m.required_qty}</td>
                        <td className="p-2 text-center text-gray-600">{m.unit || 'EA'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="border border-gray-300 rounded-lg p-3 text-xs mb-8">
              <span className="font-bold text-gray-700">{t('작업 특이사항:')}</span>
              <p className="text-gray-500 mt-1">{t('공정 표준 및 안전 수칙을 준수하고 작업 후 잔여 자재는 즉시 반납하십시오.')}</p>
            </div>

            <div className="flex justify-end gap-6 text-xs text-gray-700">
              <div className="border border-gray-300 w-28 h-20 flex flex-col justify-between p-2 text-center">
                <span className="font-bold text-gray-500">{t('작성')}</span>
                <span className="text-[10px] text-gray-400">({t('서명')})</span>
              </div>
              <div className="border border-gray-300 w-28 h-20 flex flex-col justify-between p-2 text-center">
                <span className="font-bold text-gray-500">{t('확인')}</span>
                <span className="text-[10px] text-gray-400">({t('서명')})</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
