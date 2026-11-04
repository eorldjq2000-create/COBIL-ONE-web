'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, usePathname } from 'next/navigation';
import { useLanguage } from '@/contexts/LanguageContext';
import { OrderStatusBadge } from '@/components/portal/OrderStatusBadge';
import { ShipmentStatusBadge } from '@/components/portal/ShipmentStatusBadge';
import { fetchPortalOrderDetail } from '@/lib/portal/client/portalApi';
import type { PortalOrderDetailView } from '@/lib/portal/client/types';
import { ArrowLeft, Loader2, Package, Truck } from 'lucide-react';

export default function PortalOrderDetailPage() {
  const { t } = useLanguage();
  const params = useParams();
  const pathname = usePathname();
  const orderId = String(params?.id || '');

  const [order, setOrder] = useState<PortalOrderDetailView | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const langMatch = pathname?.match(/^\/([a-z]{2})(?:\/|$)/);
  const prefix = langMatch ? `/${langMatch[1]}` : '/ko';

  useEffect(() => {
    let active = true;
    async function load() {
      if (!orderId) return;
      try {
        const data = await fetchPortalOrderDetail(orderId);
        if (active) setOrder(data);
      } catch {
        if (active) setNotFound(true);
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [orderId]);

  if (loading) {
    return (
      <div className="py-24 flex justify-center text-neutral-400">
        <Loader2 className="w-6 h-6 animate-spin" />
      </div>
    );
  }

  if (notFound || !order) {
    return (
      <div className="py-16 text-center space-y-4">
        <p className="text-sm text-neutral-500">{t('주문 정보를 찾을 수 없습니다.')}</p>
        <Link
          href={`${prefix}/portal/orders`}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{t('주문 목록으로 돌아가기')}</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Bar with Back Button */}
      <div className="flex items-center gap-3">
        <Link
          href={`${prefix}/portal/orders`}
          className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-400"
          aria-label={t('주문 목록으로 돌아가기')}
        >
          <ArrowLeft className="w-4 h-4" />
        </Link>
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">
              {order.order_number || order.id}
            </h1>
            <OrderStatusBadge stage={order.stage} />
          </div>
          <p className="text-xs text-neutral-500 mt-0.5">{t('주문일')}: {order.created_at}</p>
        </div>
      </div>

      {/* Items Table Card */}
      <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm overflow-hidden p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Package className="w-4 h-4 text-blue-600" />
          <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">{t('주문 품목 내역')}</h2>
        </div>

        <div className="overflow-x-auto border border-neutral-200 dark:border-neutral-800 rounded-xl">
          <table className="w-full text-left text-xs">
            <thead className="bg-neutral-50 dark:bg-neutral-800/60 font-semibold border-b border-neutral-200 dark:border-neutral-800">
              <tr>
                <th className="py-2.5 px-3">{t('품목명')}</th>
                <th className="py-2.5 px-3">{t('규격')}</th>
                <th className="py-2.5 px-3 text-right">{t('수량')}</th>
                <th className="py-2.5 px-3 text-right">{t('단가')}</th>
                <th className="py-2.5 px-3 text-right">{t('공급가액')}</th>
                <th className="py-2.5 px-3 text-right">{t('출하수량')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {order.items.map((item, idx) => (
                <tr key={idx}>
                  <td className="py-2.5 px-3 font-medium text-neutral-900 dark:text-neutral-100">{item.item_name}</td>
                  <td className="py-2.5 px-3 text-neutral-500">{item.spec || '-'}</td>
                  <td className="py-2.5 px-3 text-right">{Intl.NumberFormat('ko-KR').format(item.qty)}</td>
                  <td className="py-2.5 px-3 text-right">{Intl.NumberFormat('ko-KR').format(item.unit_price)}</td>
                  <td className="py-2.5 px-3 text-right font-semibold">{Intl.NumberFormat('ko-KR').format(item.amount)} {t('원')}</td>
                  <td className="py-2.5 px-3 text-right text-blue-600 dark:text-blue-400 font-medium">
                    {Intl.NumberFormat('ko-KR').format(item.shipped_qty)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex justify-between items-center p-3 bg-neutral-50 dark:bg-neutral-800/40 rounded-xl font-bold text-sm">
          <span>{t('총 주문금액')}</span>
          <span className="text-base text-blue-600 dark:text-blue-400">
            {Intl.NumberFormat('ko-KR').format(order.total_amount)} {t('원')}
          </span>
        </div>
      </div>

      {/* Linked Shipments Card */}
      {order.shipments.length > 0 && (
        <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Truck className="w-4 h-4 text-emerald-600" />
            <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">{t('연결된 출하 내역')}</h2>
          </div>
          <div className="divide-y divide-neutral-100 dark:divide-neutral-800 text-xs">
            {order.shipments.map((shp, idx) => (
              <div key={idx} className="py-3 flex items-center justify-between">
                <div>
                  <div className="font-semibold text-neutral-900 dark:text-neutral-100">{shp.shipment_no}</div>
                  <div className="text-[11px] text-neutral-400">{shp.created_at}</div>
                </div>
                <ShipmentStatusBadge status={shp.status} />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
