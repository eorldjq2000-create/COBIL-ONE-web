import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Scan } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { Shipment } from './types';
import { SalesReturnModal } from './SalesReturnModal';
import { hasPermission } from '@/utils/permissions/clientPermissions';
import { getShipmentStatus, getCarrier, getTracking, getOrderNo } from '@/lib/logistics/shipmentStatus';
import { ShipmentStatusBadge } from './ShipmentStatusBadge';
import { ShipmentRowActions } from './ShipmentRowActions';
import { ShipmentScanInspectModal } from './ShipmentScanInspectModal';
import { DeliveryNoteModal } from './DeliveryNoteModal';
import { ShipmentTrackerModal } from './ShipmentTrackerModal';

type ShipmentWithReturn = Shipment & { return_status?: 'PARTIAL' | 'FULL' | string; supply_amount?: number };

const RETURN_BTN_CLS = [
  'px-2.5 py-1.5 rounded-xl border border-rose-200 dark:border-rose-900/50',
  'bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-600 hover:text-white',
  'text-rose-700 dark:text-rose-300 text-xs font-bold transition-all shadow-sm',
].join(' ');

interface ShipmentsTableProps {
  shipments: Shipment[];
  loading: boolean;
}

export function ShipmentsTable({ shipments, loading }: ShipmentsTableProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const router = useRouter();
  const [selectedShipment, setSelectedShipment] = useState<Shipment | null>(null);
  const [returnShipment, setReturnShipment] = useState<Shipment | null>(null);
  const canWriteSales = hasPermission(appUser, 'canWriteSales');
  const [deliveryNoteShipment, setDeliveryNoteShipment] = useState<any | null>(null);

  // Barcode Inspection State
  const [inspectingShipment, setInspectingShipment] = useState<Shipment | null>(null);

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
                const currentStatus = getShipmentStatus(s);
                return (
                  <tr
                    key={s.id}
                    className="border-b border-slate-50 dark:border-slate-800 hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <td
                      onClick={() => setSelectedShipment(s)}
                      className="px-6 py-4 font-mono font-semibold text-blue-600 dark:text-blue-400 cursor-pointer hover:underline"
                    >
                      {(s as any).document_no || s.shipment_no || (s.id ? s.id.slice(0, 8).toUpperCase() : '-')}
                    </td>
                    <td className="px-6 py-4 font-mono text-xs">{getOrderNo(s) || s.sales_order_id || '-'}</td>
                    <td className="px-6 py-4 font-semibold text-xs">{s.client_name || '-'}</td>
                    <td className="px-6 py-4 text-xs">{(s as any).carrier_id || getCarrier(s) || '-'}</td>
                    <td className="px-6 py-4 font-mono text-xs">{(s as any).tracking_no || getTracking(s) || '-'}</td>
                    <td className="px-6 py-4">
                      <ShipmentStatusBadge shipment={s} />
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex justify-end gap-1.5">
                        <ShipmentRowActions shipment={s} />
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setInspectingShipment(s);
                          }}
                          className="px-2.5 py-1.5 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/30 hover:bg-blue-600 hover:text-white dark:hover:bg-blue-600 text-blue-700 dark:text-blue-300 text-xs font-bold transition-all flex items-center gap-1 shadow-sm"
                          title={t('스마트폰/웹캠 바코드 출하 검수')}
                        >
                          <Scan className="w-3.5 h-3.5" /> {t('검수')}
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeliveryNoteShipment(s);
                          }}
                          className="px-2.5 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800 hover:bg-neutral-900 hover:text-white dark:hover:bg-neutral-100 dark:hover:text-black text-xs font-bold transition-all shadow-sm"
                        >
                          명세표
                        </button>
                        {canWriteSales && ['SHIPPED', 'PARTIAL_SHIPPED', 'DELIVERED'].includes(currentStatus)
                          && Boolean(s.sales_order_id) && (s as ShipmentWithReturn).return_status !== 'FULL'
                          && (s as ShipmentWithReturn).supply_amount !== undefined && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setReturnShipment(s);
                            }}
                            className={RETURN_BTN_CLS}
                          >
                            {t('반품')}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* 스마트폰/웹캠 실시간 바코드 출하 검수 모달 */}
      {inspectingShipment && (
        <ShipmentScanInspectModal
          shipment={inspectingShipment}
          onClose={() => setInspectingShipment(null)}
        />
      )}

      {/* 배송 상태 추적 모달 */}
      {selectedShipment && <ShipmentTrackerModal selectedShipment={selectedShipment} onClose={() => setSelectedShipment(null)} />}

      {/* A4 표준 거래명세서 (Delivery Note) 인쇄 모달 */}
      {deliveryNoteShipment && <DeliveryNoteModal deliveryNoteShipment={deliveryNoteShipment} onClose={() => setDeliveryNoteShipment(null)} />}

      {returnShipment && (
        <SalesReturnModal
          shipment={returnShipment}
          onClose={() => setReturnShipment(null)}
          onSuccess={() => {
            setReturnShipment(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
