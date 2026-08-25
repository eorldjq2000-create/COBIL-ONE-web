import React, { useState } from 'react';
import { X, Printer, FileText } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { ShipmentTracker } from '@/components/dashboard/ShipmentTracker';
import { Shipment } from './types';

interface ShipmentsTableProps {
  shipments: Shipment[];
  loading: boolean;
}

export function ShipmentsTable({ shipments, loading }: ShipmentsTableProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [selectedShipment, setSelectedShipment] = useState<Shipment | null>(null);
  const [deliveryNoteShipment, setDeliveryNoteShipment] = useState<any | null>(null);

  return (
    <div className="bg-white dark:bg-slate-900 rounded-[24px] border border-slate-100 dark:border-slate-800 p-6 shadow-sm">
      <h2 className="text-lg font-black text-slate-800 dark:text-white mb-4">
        {t('실시간 출하 및 배송 지시 대장')}
      </h2>
      {loading ? (
        <div className="text-center py-12 text-slate-400">{t('출하 대장을 로딩 중입니다...')}</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-600 dark:text-slate-300">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-100 dark:border-slate-800 text-slate-400 font-semibold text-xs">
                <th className="px-6 py-4">{t('출하 송장 ID')}</th>
                <th className="px-6 py-4">{t('수주서 번호')}</th>
                <th className="px-6 py-4">{t('거래처')}</th>
                <th className="px-6 py-4">{t('배송 택배사')}</th>
                <th className="px-6 py-4">{t('운송장 번호')}</th>
                <th className="px-6 py-4">{t('현재 상태')}</th>
                <th className="px-6 py-4 text-right">{t('거래명세서')}</th>
              </tr>
            </thead>
            <tbody>
              {shipments.map((s) => {
                const currentStatus = s.status || s.status_history?.[s.status_history.length - 1]?.status || 'READY';
                return (
                  <tr
                    key={s.id}
                    className="border-b border-slate-50 dark:border-slate-800 hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <td
                      onClick={() => setSelectedShipment(s)}
                      className="px-6 py-4 font-mono font-semibold text-blue-600 dark:text-blue-400 cursor-pointer hover:underline"
                    >
                      {s.shipment_no || (s.id ? s.id.slice(0, 8).toUpperCase() : '-')}
                    </td>
                    <td className="px-6 py-4 font-mono text-xs">{s.sales_order_no || s.order_number || s.sales_order_id || '-'}</td>
                    <td className="px-6 py-4 font-semibold text-xs">{s.client_name || '-'}</td>
                    <td className="px-6 py-4 text-xs">{s.carrier_name || s.carrier || 'CJ대한통운'}</td>
                    <td className="px-6 py-4 font-mono text-xs">{s.tracking_number || s.invoice_no || '-'}</td>
                    <td className="px-6 py-4">
                      <span
                        className={`px-2.5 py-1 text-xs font-semibold rounded-full border ${
                          currentStatus === 'DELIVERED' || currentStatus === 'SHIPPED'
                            ? 'bg-emerald-50 text-emerald-600 border-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-400'
                            : currentStatus === 'PARTIAL_SHIPPED'
                            ? 'bg-amber-50 text-amber-600 border-amber-100 dark:bg-amber-500/10 dark:text-amber-400'
                            : 'bg-indigo-50 text-indigo-600 border-indigo-100 dark:bg-indigo-500/10 dark:text-indigo-400'
                        }`}
                      >
                        {currentStatus === 'DELIVERED' || currentStatus === 'SHIPPED' ? t('출하완료') : currentStatus === 'PARTIAL_SHIPPED' ? t('부분출하') : t('출하준비')}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeliveryNoteShipment(s);
                        }}
                        className="px-3 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800 hover:bg-blue-600 hover:text-white dark:hover:bg-blue-600 text-xs font-bold transition-all shadow-sm"
                      >
                        명세표 인쇄
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* 배송 상태 추적 모달 */}
      {selectedShipment && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white/80 dark:bg-slate-900/80 rounded-[32px] border border-white/20 shadow-2xl w-full max-w-2xl relative overflow-hidden">
            <button
              className="absolute top-4 right-4 p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full z-50 cursor-pointer"
              onClick={() => setSelectedShipment(null)}
            >
              <X className="w-5 h-5 text-slate-400" />
            </button>
            <ShipmentTracker
              shipmentId={selectedShipment.invoice_no || selectedShipment.tracking_number || selectedShipment.id}
              statusHistory={selectedShipment.status_history || []}
            />
          </div>
        </div>
      )}

      {/* A4 표준 거래명세서 (Delivery Note) 인쇄 모달 */}
      {deliveryNoteShipment && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto print:p-0 print:bg-white">
          <div className="bg-white text-black w-full max-w-4xl rounded-3xl p-8 shadow-2xl relative print:w-full print:max-w-none print:shadow-none print:p-0">
            {/* Modal Controls (Hidden in Print) */}
            <div className="flex justify-between items-center mb-6 pb-4 border-b border-neutral-200 print:hidden">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-blue-600" />
                <h3 className="font-bold text-lg">거래명세표 (A4) 출력 미리보기</h3>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => window.print()}
                  className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-4 py-2 rounded-xl text-sm flex items-center gap-1.5 shadow-md"
                >
                  <Printer className="w-4 h-4" /> 출력하기 (Print)
                </button>
                <button
                  onClick={() => setDeliveryNoteShipment(null)}
                  className="p-2 text-neutral-400 hover:text-black rounded-xl"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>
            </div>

            {/* A4 Printable Document Body */}
            <div className="border border-neutral-300 p-8 rounded-lg bg-white print:border-none print:p-0">
              <div className="text-center mb-8 border-b-2 border-black pb-4">
                <h1 className="text-3xl font-extrabold tracking-widest uppercase mb-1">거 래 명 세 표 (공급받는자 보관용)</h1>
                <p className="text-xs text-neutral-500 font-mono">
                  출하번호: {deliveryNoteShipment.shipment_no || deliveryNoteShipment.id} | 수주번호: {deliveryNoteShipment.sales_order_no || deliveryNoteShipment.order_number || '-'}
                </p>
              </div>

              {/* 2단 공급자 / 공급받는자 */}
              <div className="grid grid-cols-2 gap-6 mb-6 text-xs">
                <div className="border border-neutral-300 p-3 rounded">
                  <h4 className="font-bold border-b border-neutral-200 pb-1 mb-2 text-blue-900">공급받는자 (고객)</h4>
                  <p className="font-bold text-sm mb-1">{deliveryNoteShipment.client_name || '거래처 귀하'}</p>
                  <p>납품일자: {new Date(deliveryNoteShipment.shipped_at?.seconds ? deliveryNoteShipment.shipped_at.seconds * 1000 : Date.now()).toLocaleDateString()}</p>
                  <p>배송방법: {deliveryNoteShipment.carrier_name || deliveryNoteShipment.carrier || '직접배송/택배'}</p>
                  <p>운송장: {deliveryNoteShipment.tracking_number || deliveryNoteShipment.invoice_no || '-'}</p>
                </div>
                <div className="border border-neutral-300 p-3 rounded">
                  <h4 className="font-bold border-b border-neutral-200 pb-1 mb-2 text-blue-900">공급자 (당사)</h4>
                  <p className="font-bold text-sm mb-1">{appUser?.company_code || 'COBIL-ONE ERP'}</p>
                  <p>출하 사업장: {deliveryNoteShipment.branch_id || '본사'}</p>
                  <p>출하 창고: {deliveryNoteShipment.warehouse_id || '기본창고'}</p>
                </div>
              </div>

              {/* 품목 리스트 */}
              <table className="w-full border-collapse border border-neutral-300 text-xs mb-6">
                <thead className="bg-neutral-100 border-b border-neutral-300 font-bold">
                  <tr>
                    <th className="border border-neutral-300 p-2 text-center w-10">No</th>
                    <th className="border border-neutral-300 p-2 text-left">품목명</th>
                    <th className="border border-neutral-300 p-2 text-left">규격 / 사양</th>
                    <th className="border border-neutral-300 p-2 text-right w-16">수량</th>
                    <th className="border border-neutral-300 p-2 text-right w-24">단가</th>
                    <th className="border border-neutral-300 p-2 text-right w-28">공급가액</th>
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
                    <td colSpan={4} className="border border-neutral-300 p-2 text-center">합 계 금 액</td>
                    <td colSpan={2} className="border border-neutral-300 p-2 text-right text-base text-blue-900 font-mono">
                      ₩ {(deliveryNoteShipment.total_amount || 0).toLocaleString()} 원
                    </td>
                  </tr>
                </tfoot>
              </table>

              <div className="border border-neutral-300 p-3 rounded text-xs text-neutral-700 flex justify-between items-center">
                <span>* 위 물품을 정히 영수(인수)합니다.</span>
                <span className="font-bold">인수인(서명): _____________________ (인)</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

