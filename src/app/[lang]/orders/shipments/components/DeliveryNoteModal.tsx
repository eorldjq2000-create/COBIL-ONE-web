import React, { useRef, useState } from 'react';
import { X, Printer, FileText, Download } from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { exportElementToPdf } from '@/lib/pdf/exportElementToPdf';
import { toKstDateString } from '@/lib/kst';
import { formatBizNo } from '@/lib/company/companyProfile';
import ModalPortal from '@/components/common/ModalPortal';
import DocumentCompanyHeader from '@/components/documents/DocumentCompanyHeader';

export function resolveClientBizNo(shipment: any): string {
  if (!shipment) return '';
  return String(
    shipment.client_biz_no ||
    shipment.client?.biz_no ||
    shipment.biz_no ||
    shipment.business_number ||
    shipment.client_business_number ||
    ''
  ).trim();
}

export function parseDeliveryDateKst(shippedAt?: { seconds?: number } | string | number | Date | null): string {
  if (!shippedAt) return toKstDateString();
  if (typeof shippedAt === 'object' && 'seconds' in shippedAt && typeof shippedAt.seconds === 'number') {
    return toKstDateString(new Date(shippedAt.seconds * 1000));
  }
  if (shippedAt instanceof Date && !isNaN(shippedAt.getTime())) {
    return toKstDateString(shippedAt);
  }
  if (typeof shippedAt === 'string' || typeof shippedAt === 'number') {
    const d = new Date(shippedAt);
    if (!isNaN(d.getTime())) return toKstDateString(d);
  }
  return toKstDateString();
}

/** A4 표준 거래명세서(Delivery Note) 인쇄·PDF 저장 모달 */
interface Props {
  deliveryNoteShipment: any;
  onClose: () => void;
}

export function DeliveryNoteModal({ deliveryNoteShipment, onClose }: Props) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const deliveryNotePrintRef = useRef<HTMLDivElement | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const clientBizNo = resolveClientBizNo(deliveryNoteShipment);
  const deliveryDateStr = parseDeliveryDateKst(deliveryNoteShipment?.shipped_at);

  const handleExportDeliveryNotePdf = async () => {
    if (!deliveryNotePrintRef.current || !deliveryNoteShipment || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const client = deliveryNoteShipment.client_name || t('거래처');
      const fileName = `거래명세표_${client}_${deliveryDateStr}`;
      await exportElementToPdf(deliveryNotePrintRef.current, fileName);
    } catch (err) {
      console.error('Delivery note PDF export error:', err);
      toast.error(t('PDF 저장에 실패했습니다.'));
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <ModalPortal>
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto print:p-0 print:bg-white">
          <div className="bg-white text-black w-full max-w-4xl rounded-3xl p-8 shadow-2xl relative print:w-full print:max-w-none print:shadow-none print:p-0">
            {/* Modal Controls (Hidden in Print) */}
            <div className="flex justify-between items-center mb-6 pb-4 border-b border-neutral-200 print:hidden">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-blue-600" />
                <h3 className="font-bold text-lg">{t('거래명세표 (A4) 출력 미리보기')}</h3>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleExportDeliveryNotePdf}
                  disabled={isExportingPdf}
                  className="bg-neutral-800 hover:bg-neutral-900 disabled:opacity-50 text-white font-bold px-4 py-2 rounded-xl text-sm flex items-center gap-1.5 shadow-md"
                >
                  <Download className="w-4 h-4" />
                  <span>{isExportingPdf ? t('PDF 저장중...') : t('PDF 저장')}</span>
                </button>
                <button
                  onClick={() => window.print()}
                  className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-4 py-2 rounded-xl text-sm flex items-center gap-1.5 shadow-md"
                >
                  <Printer className="w-4 h-4" /> {t('출력하기 (Print)')}
                </button>
                <button
                  onClick={onClose}
                  className="p-2 text-neutral-400 hover:text-black rounded-xl"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>
            </div>

            {/* A4 Printable Document Body */}
            <div ref={deliveryNotePrintRef} className="doc-print border border-neutral-300 p-8 rounded-lg bg-white print:border-none print:p-0">
              <div className="text-center mb-8 border-b-2 border-black pb-4">
                <h1 className="text-3xl font-extrabold tracking-widest uppercase mb-1">{t('거 래 명 세 표 (공급받는자 보관용)')}</h1>
                <p className="text-xs text-neutral-500 font-mono">
                  {t('출하번호')}: {deliveryNoteShipment.shipment_no || deliveryNoteShipment.id} | {t('수주번호')}: {deliveryNoteShipment.sales_order_no || deliveryNoteShipment.order_number || '-'}
                </p>
              </div>

              {/* 2단 공급자 / 공급받는자 */}
              <div className="grid grid-cols-2 gap-6 mb-6 text-xs">
                <div className="border border-neutral-300 p-3 rounded">
                  <h4 className="font-bold border-b border-neutral-200 pb-1 mb-2 text-blue-900">{t('공급받는자 (고객)')}</h4>
                  <p className="font-bold text-sm mb-1">{deliveryNoteShipment.client_name || t('거래처 귀하')}</p>
                  {clientBizNo ? (
                    <p>{t('사업자번호')}: {formatBizNo(clientBizNo)}</p>
                  ) : null}
                  <p>{t('납품일자')}: {deliveryDateStr}</p>
                  <p>{t('배송방법')}: {deliveryNoteShipment.carrier_name || deliveryNoteShipment.carrier || t('직접배송/택배')}</p>
                  <p>{t('운송장')}: {deliveryNoteShipment.tracking_number || deliveryNoteShipment.invoice_no || '-'}</p>
                </div>
                <DocumentCompanyHeader
                  appUser={appUser}
                  title={t('공급자 (당사)')}
                  showSeal={true}
                  extraChildren={
                    <>
                      <p>{t('출하 사업장')}: {deliveryNoteShipment.branch_id || '본사'}</p>
                      <p>{t('출하 창고')}: {deliveryNoteShipment.warehouse_id || '기본창고'}</p>
                    </>
                  }
                />
              </div>

              {/* 품목 리스트 */}
              <table className="w-full border-collapse border border-neutral-300 text-xs mb-6">
                <thead className="bg-neutral-100 border-b border-neutral-300 font-bold">
                  <tr>
                    <th className="border border-neutral-300 p-2 text-center w-10">No</th>
                    <th className="border border-neutral-300 p-2 text-left">{t('품목명')}</th>
                    <th className="border border-neutral-300 p-2 text-left">{t('규격 / 사양')}</th>
                    <th className="border border-neutral-300 p-2 text-right w-16">{t('수량')}</th>
                    <th className="border border-neutral-300 p-2 text-right w-24">{t('단가')}</th>
                    <th className="border border-neutral-300 p-2 text-right w-28">{t('공급가액')}</th>
                  </tr>
                </thead>
                <tbody>
                  {(deliveryNoteShipment.items || []).map((it: any, idx: number) => {
                    const q = Number(it.qty) || Number(it.quantity) || 1;
                    const p = Number(it.unit_price) || Number(it.price) || 0;
                    const tot = q * p;
                    return (
                      <tr key={idx}>
                        <td className="border border-neutral-300 p-2 text-center">{idx + 1}</td>
                        <td className="border border-neutral-300 p-2 font-bold">{it.item_name}</td>
                        <td className="border border-neutral-300 p-2 text-neutral-600">{it.spec || '-'}</td>
                        <td className="border border-neutral-300 p-2 text-right">{q.toLocaleString()}</td>
                        <td className="border border-neutral-300 p-2 text-right font-mono">{p.toLocaleString()}</td>
                        <td className="border border-neutral-300 p-2 text-right font-mono">{tot.toLocaleString()}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="bg-neutral-50 font-bold">
                  <tr>
                    <td colSpan={4} className="border border-neutral-300 p-2 text-center">{t('합 계 금 액')}</td>
                    <td colSpan={2} className="border border-neutral-300 p-2 text-right text-base text-blue-900 font-mono">
                      {(deliveryNoteShipment.total_amount || 0).toLocaleString()} {t('원')}
                    </td>
                  </tr>
                </tfoot>
              </table>

              <div className="border border-neutral-300 p-3 rounded text-xs text-neutral-700 flex justify-between items-center">
                <span>{t('* 위 물품을 정히 영수(인수)합니다.')}</span>
                <span className="font-bold">{t('인수인(서명): _____________________ (인)')}</span>
              </div>
            </div>
          </div>
        </div>
    </ModalPortal>
  );
}
