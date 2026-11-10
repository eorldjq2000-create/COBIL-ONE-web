'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLanguage } from '@/contexts/LanguageContext';
import { usePortal } from '@/components/portal/PortalContext';
import { PortalSummaryCards } from '@/components/portal/PortalSummaryCards';
import { ShipmentStatusBadge } from '@/components/portal/ShipmentStatusBadge';
import { DeliveryNoteModal } from '@/components/portal/DeliveryNoteModal';
import { getPortalAuthToken } from '@/lib/portal/client/portalApi';
import type { PortalSummaryResponse, PortalShipmentSummaryView, PortalDeliveryNoteView } from '@/lib/portal/client/types';
import { FileText, ArrowRight, Loader2 } from 'lucide-react';

async function fetchV2PortalSummary(companyId?: string): Promise<PortalSummaryResponse | null> {
  const token = await getPortalAuthToken().catch(() => null);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (companyId) headers['x-company-id'] = companyId;

  const res = await fetch('/api/v2/portal/summary', { method: 'GET', headers });
  if (!res.ok) return null;
  return res.json();
}

async function fetchV2PortalShipments(companyId?: string): Promise<PortalShipmentSummaryView[]> {
  const token = await getPortalAuthToken().catch(() => null);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (companyId) headers['x-company-id'] = companyId;

  const res = await fetch('/api/v2/portal/shipments', { method: 'GET', headers });
  if (!res.ok) return [];
  const data = await res.json();
  if (!Array.isArray(data?.rows)) return [];
  return data.rows.map((r: any) => ({
    id: r.id, shipment_no: r.document_no, created_at: r.shipped_at ?? '',
    status: r.status, carrier_name: '', tracking_number: r.tracking_no ?? '',
    delivered_at: r.delivered_at ?? undefined,
  }));
}

async function fetchV2PortalDeliveryNote(id: string, companyId?: string): Promise<PortalDeliveryNoteView | null> {
  const token = await getPortalAuthToken().catch(() => null);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (companyId) headers['x-company-id'] = companyId;

  const res = await fetch(`/api/v2/portal/shipments/${encodeURIComponent(id)}/delivery-note`, {
    method: 'GET',
    headers,
  });
  if (!res.ok) return null;
  return res.json();
}

export default function PortalSummaryPage() {
  const { t } = useLanguage();
  const { me } = usePortal();
  const pathname = usePathname();
  const companyId = (me as { company_id?: string } | null)?.company_id || '';

  const [summary, setSummary] = useState<PortalSummaryResponse | null>(null);
  const [shipments, setShipments] = useState<PortalShipmentSummaryView[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedNote, setSelectedNote] = useState<PortalDeliveryNoteView | null>(null);
  const [noteLoading, setNoteLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);

  const langMatch = pathname?.match(/^\/([a-z]{2})(?:\/|$)/);
  const prefix = langMatch ? `/${langMatch[1]}` : '/ko';

  useEffect(() => {
    let isMounted = true;
    async function loadData() {
      try {
        const [sumRes, shpRes] = await Promise.all([
          fetchV2PortalSummary(companyId).catch(() => null),
          fetchV2PortalShipments(companyId).catch(() => []),
        ]);
        if (isMounted) {
          setSummary(sumRes);
          setShipments(shpRes.slice(0, 5));
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    }
    loadData();
    return () => {
      isMounted = false;
    };
  }, [companyId]);

  const handleOpenDeliveryNote = async (id?: string) => {
    if (!id) return;
    setNoteLoading(true);
    try {
      const note = await fetchV2PortalDeliveryNote(id, companyId);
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
      {/* Welcome header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <h1 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">
            {me?.client_name ? `${me.client_name} ${t('요약')}` : t('거래처 대시보드')}
          </h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
            {summary?.as_of ? `${t('기준시점')}: ${summary.as_of}` : t('실시간 거래 현황입니다')}
          </p>
        </div>
      </div>

      {/* 3 Metric Cards */}
      <PortalSummaryCards summary={summary} loading={loading} />

      {/* Recent Shipments Section */}
      <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 p-5 space-y-4 shadow-sm">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
            {t('최근 출하 내역')}
          </h2>
          <Link
            href={`${prefix}/portal/shipments`}
            className="text-xs font-medium text-blue-600 hover:text-blue-700 flex items-center gap-1"
          >
            <span>{t('전체보기')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {loading ? (
          <div className="py-8 flex justify-center text-neutral-400">
            <Loader2 className="w-5 h-5 animate-spin" />
          </div>
        ) : shipments.length === 0 ? (
          <div className="py-8 text-center text-xs text-neutral-400">
            {t('최근 출하 내역이 없습니다.')}
          </div>
        ) : (
          <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {shipments.map((shp) => (
              <div
                key={shp.id || shp.shipment_no}
                className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center text-neutral-600 dark:text-neutral-400">
                    <FileText className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="font-semibold text-neutral-900 dark:text-neutral-100">
                      {shp.shipment_no}
                    </div>
                    <div className="text-[11px] text-neutral-400">
                      {shp.created_at} {shp.order_number ? `· ${shp.order_number}` : ''}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-auto">
                  <ShipmentStatusBadge status={shp.status} />
                  {shp.id && (
                    <button
                      type="button"
                      onClick={() => handleOpenDeliveryNote(shp.id)}
                      disabled={noteLoading}
                      className="px-2.5 py-1 text-xs rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800 font-medium transition-colors"
                    >
                      {t('명세서')}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <DeliveryNoteModal
        note={selectedNote}
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
      />
    </div>
  );
}
