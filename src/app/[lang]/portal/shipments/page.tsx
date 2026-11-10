'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { ShipmentStatusBadge } from '@/components/portal/ShipmentStatusBadge';
import { DeliveryNoteModal } from '@/components/portal/DeliveryNoteModal';
import { portalFetch, fetchPortalDeliveryNote } from '@/lib/portal/client/portalApi';
import { portalTrackingUrl } from '@/lib/portal/trackingUrl';
import type { PortalShipmentSummaryView, PortalDeliveryNoteView } from '@/lib/portal/client/types';
import { Truck, ExternalLink, FileText, Loader2 } from 'lucide-react';

function mapShipmentRow(row: any): PortalShipmentSummaryView {
  const carrier = row.carrier_name || row.carrier_id || '';
  const trackingNo = row.tracking_number || row.tracking_no || '';
  return {
    id: row.id,
    shipment_no: row.shipment_no || row.document_no || '',
    order_number: row.order_number || row.sales_order_id || '',
    created_at: row.created_at || row.shipped_at || '',
    status: row.status || 'SHIPPED',
    carrier_name: carrier,
    tracking_number: trackingNo,
    tracking_url: row.tracking_url || portalTrackingUrl(carrier, trackingNo),
    delivered_at: row.delivered_at,
  };
}

export default function PortalShipmentsPage() {
  const { t } = useLanguage();

  const [shipments, setShipments] = useState<PortalShipmentSummaryView[]>([]);
  const [nextCursor, setNextCursor] = useState<string | undefined>();
  const [cursorHistory, setCursorHistory] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedNote, setSelectedNote] = useState<PortalDeliveryNoteView | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [noteLoading, setNoteLoading] = useState(false);

  const loadShipments = useCallback(async (cursor?: string) => {
    setLoading(true);
    try {
      const url = cursor ? `/api/v2/portal/shipments?cursor=${encodeURIComponent(cursor)}` : '/api/v2/portal/shipments';
      const res = await portalFetch<{ rows?: any[]; shipments?: any[]; next_cursor?: string }>(url);
      setShipments((res.rows || res.shipments || []).map(mapShipmentRow));
      setNextCursor(res.next_cursor);
    } catch {
      setShipments([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadShipments();
  }, [loadShipments]);

  const handleNextPage = () => {
    if (!nextCursor) return;
    setCursorHistory((prev) => [...prev, nextCursor]);
    loadShipments(nextCursor);
  };

  const handlePrevPage = () => {
    const history = [...cursorHistory];
    history.pop();
    const prevCursor = history[history.length - 1];
    setCursorHistory(history);
    loadShipments(prevCursor);
  };

  const handleOpenDeliveryNote = async (id?: string) => {
    if (!id) return;
    setNoteLoading(true);
    try {
      const note = await fetchPortalDeliveryNote(id);
      setSelectedNote(note);
      setModalOpen(true);
    } catch {
      // ignore
    } finally {
      setNoteLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">{t('출하 및 배송 내역')}</h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">{t('배송 현황과 거래명세서를 조회할 수 있습니다')}</p>
        </div>
      </div>

      <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm overflow-hidden">
        {loading ? (
          <div className="py-16 flex justify-center text-neutral-400">
            <Loader2 className="w-6 h-6 animate-spin" />
          </div>
        ) : shipments.length === 0 ? (
          <div className="py-16 text-center text-xs text-neutral-400 space-y-2">
            <Truck className="w-8 h-8 mx-auto text-neutral-300" />
            <p>{t('출하 내역이 없습니다.')}</p>
          </div>
        ) : (
          <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {shipments.map((shp) => (
              <div
                key={shp.id || shp.shipment_no}
                className="p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm text-neutral-900 dark:text-neutral-100">
                      {shp.shipment_no}
                    </span>
                    <ShipmentStatusBadge status={shp.status} />
                  </div>
                  <div className="text-neutral-500 dark:text-neutral-400 flex flex-wrap items-center gap-x-2">
                    <span>{shp.created_at}</span>
                    {shp.order_number && (
                      <>
                        <span>·</span>
                        <span>{t('주문번호')}: {shp.order_number}</span>
                      </>
                    )}
                    {shp.carrier_name && (
                      <>
                        <span>·</span>
                        <span>{shp.carrier_name} {shp.tracking_number}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end md:self-auto">
                  {shp.tracking_url && (
                    <a
                      href={shp.tracking_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800 font-medium flex items-center gap-1 transition-colors"
                    >
                      <span>{t('배송조회')}</span>
                      <ExternalLink className="w-3 h-3 text-neutral-400" />
                    </a>
                  )}
                  {shp.id && (
                    <button
                      type="button"
                      onClick={() => handleOpenDeliveryNote(shp.id)}
                      disabled={noteLoading}
                      className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium flex items-center gap-1 transition-colors"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>{t('명세서 보기')}</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Pagination */}
        <div className="p-3 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between text-xs">
          <button
            type="button"
            onClick={handlePrevPage}
            disabled={cursorHistory.length === 0 || loading}
            className="px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800 disabled:opacity-40 font-medium"
          >
            {t('이전')}
          </button>
          <span className="text-neutral-400">
            {t('페이지')} {cursorHistory.length + 1}
          </span>
          <button
            type="button"
            onClick={handleNextPage}
            disabled={!nextCursor || loading}
            className="px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800 disabled:opacity-40 font-medium"
          >
            {t('다음')}
          </button>
        </div>
      </div>

      <DeliveryNoteModal
        note={selectedNote}
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
      />
    </div>
  );
}
