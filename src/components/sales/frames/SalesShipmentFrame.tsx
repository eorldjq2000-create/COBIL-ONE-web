"use client";
import React, { useState, useEffect, useRef } from 'react';
import { PackageCheck, Truck, CheckCircle2, AlertCircle } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";
import { v2List, v2Mutate } from "@/lib/v2/client";
import { toast } from 'sonner';
import ShipmentAsnTable from "./ShipmentAsnTable";
import { useShipmentAsn } from "@/hooks/scm/useShipmentAsn";

interface SalesShipmentFrameProps { salesOrders: any[]; canWrite: boolean; onRefresh?: () => void; }
export default function SalesShipmentFrame({ salesOrders, canWrite, onRefresh }: SalesShipmentFrameProps) {
  const { t } = useLanguage();
  const asn = useShipmentAsn();
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [warehouses, setWarehouses] = useState<{ id: string; name: string }[]>([]);
  const [selectedWarehouseId, setSelectedWarehouseId] = useState("");
  const [lineQtys, setLineQtys] = useState<Record<string, Record<string, number>>>({});
  const idemRef = useRef<{ sig: string; key: string } | null>(null);
  useEffect(() => {
    v2List<any>("warehouses", { limit: 100 })
      .then((res) =>
        setWarehouses(
          (res.rows || []).map((d: any) => ({
            id: d.id,
            name: `[${d.branch_id || "공통"}] ${d.name || d.warehouse_code || d.id}`,
          }))
        )
      )
      .catch(console.error);
  }, []);
  const pendingOrders = salesOrders.filter(o => !['SHIPPED', 'CANCELED', 'CANCELLED', 'REJECTED'].includes(o.status));
  const handleQtyChange = (orderId: string, itemKey: string, val: number, maxQty: number) => {
    const clamped = Math.max(0, Math.min(maxQty, Math.floor(val)));
    setLineQtys(prev => ({ ...prev, [orderId]: { ...(prev[orderId] || {}), [itemKey]: isNaN(clamped) ? 0 : clamped } }));
  };
  const handleProcessShipment = async (order: any) => {
    if (!canWrite) return toast.error(t('출하 처리 권한이 없습니다.'));
    if (!selectedWarehouseId) return toast.error(t('창고를 선택해주세요.'));
    const orderItems = Array.isArray(order.items) ? order.items : [];
    let lines: { sales_order_line_id: string; quantity: number }[] | undefined = undefined;
    if (orderItems.length > 0) {
      const builtLines: { sales_order_line_id: string; quantity: number }[] = [];
      for (let idx = 0; idx < orderItems.length; idx++) {
        const item = orderItems[idx], itemKey = String(item.item_id || item.docId || idx);
        const remaining = Math.max(0, (Number(item.quantity ?? item.qty) || 0) - (Number(item.shipped_qty) || 0));
        if (remaining <= 0) continue;
        const q = lineQtys[order.id]?.[itemKey] ?? remaining;
        if (q > 0) builtLines.push({ sales_order_line_id: String(item.sales_order_line_id || item.id || itemKey), quantity: q });
      }
      if (builtLines.length === 0) return toast.error(t('출하할 수량을 1개 이상 입력해주세요.'));
      lines = builtLines;
    }
    const payload = {
      sales_order_id: order.id,
      from_location_id: selectedWarehouseId,
      ...(lines?.length ? { lines } : {}),
    };
    const sig = JSON.stringify(['POST', '/api/v2/shipments', payload]);
    if (!idemRef.current || idemRef.current.sig !== sig) {
      idemRef.current = { sig, key: crypto.randomUUID() };
    }
    const idempotencyKey = idemRef.current.key;
    setSubmittingId(order.id);
    try {
      const res = await v2Mutate<{ skippedLinks?: string[] }>('/api/v2/shipments', {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify(payload),
      });
      idemRef.current = null;
      toast.success(t('성공적으로 출하 처리되었습니다.'));
      if (res?.skippedLinks?.length) toast.warning(t('출하는 처리됐지만 회계 전표가 자동으로 만들어지지 않았습니다. 회계 설정을 확인하세요.'));
      if (onRefresh) onRefresh();
      asn.reload();
    } catch (err: any) {
      toast.error(err.message || t('출하 처리 실패'));
    } finally { setSubmittingId(null); }
  };
  return (
    <div className="w-full h-full p-6 bg-slate-50 dark:bg-neutral-900 overflow-y-auto">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-200 dark:border-neutral-800 gap-4">
          <div className="flex items-center space-x-3">
            <div className="p-3 bg-blue-600/10 text-blue-600 rounded-xl"><Truck className="w-6 h-6" /></div>
            <div>
              <h1 className="text-2xl font-bold text-slate-800 dark:text-white">{t('물류 출하 지시 및 관리')}</h1>
              <p className="text-sm text-slate-500 dark:text-neutral-400">{t('승인된 수주 건을 출하 처리하여 재고 입출고 및 배송 트랜잭션으로 연동합니다.')}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <label className="text-xs font-bold text-slate-600 dark:text-neutral-400 whitespace-nowrap">{t('대상 창고 지정 *')}</label>
            <select value={selectedWarehouseId} onChange={(e) => setSelectedWarehouseId(e.target.value)} className="border border-slate-200 dark:border-neutral-700 dark:bg-neutral-800 rounded-lg px-3 py-2 text-sm min-w-[200px]">
              <option value="">{t('창고를 선택하세요')}</option>
              {warehouses.map((wh) => (<option key={wh.id} value={wh.id}>{wh.name}</option>))}
            </select>
          </div>
        </div>
        <div className="space-y-4">
          <h2 className="text-lg font-bold text-slate-700 dark:text-neutral-300 flex items-center gap-2">
            <AlertCircle className="w-5 h-5 text-amber-500" />{t('출하 대기 수주 목록')} ({pendingOrders.length})
          </h2>
          {pendingOrders.length === 0 ? (
            <div className="p-8 text-center bg-white dark:bg-neutral-800 rounded-xl border border-slate-200 dark:border-neutral-700 text-slate-400">{t('현재 출하 대기 중인 수주 내역이 없습니다.')}</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {pendingOrders.map((order) => {
                const orderItems = Array.isArray(order.items) ? order.items : [];
                const isPartial = order.status === 'PARTIALLY_SHIPPED' || order.status === 'PARTIAL_SHIPPED';
                return (
                  <div key={order.id} className="p-5 bg-white dark:bg-neutral-800 rounded-xl border border-slate-200 dark:border-neutral-700 shadow-sm space-y-4">
                    <div className="flex justify-between items-start">
                      <div>
                        <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${isPartial ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300'}`}>
                          {isPartial ? t('부분출하') : t('출하 대기')}
                        </span>
                        <h3 className="font-bold text-slate-800 dark:text-white mt-2">{order.title}</h3>
                        <p className="text-sm text-slate-500">{order.client}</p>
                      </div>
                      <span className="text-base font-bold text-blue-600">{(order.amount || 0).toLocaleString()}{t('원')}</span>
                    </div>
                    {orderItems.length > 0 && (
                      <div className="space-y-2 border-t border-slate-100 dark:border-neutral-700/60 pt-3">
                        <div className="text-xs font-bold text-slate-600 dark:text-neutral-400">{t('품목별 출하 수량')}</div>
                        <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                          {orderItems.map((item: any, idx: number) => {
                            const itemKey = String(item.item_id || item.docId || idx);
                            const total = Number(item.quantity ?? item.qty) || 0, shipped = Number(item.shipped_qty || 0);
                            const remaining = Math.max(0, total - shipped), inputQty = lineQtys[order.id]?.[itemKey] ?? remaining;
                            return (
                              <div key={itemKey} className="flex items-center justify-between text-xs bg-slate-50 dark:bg-neutral-750 p-2 rounded-lg gap-2">
                                <div className="min-w-0 flex-1 truncate">
                                  <span className="font-medium text-slate-800 dark:text-white">{item.item_name || item.name || itemKey}</span>
                                  <span className="text-[11px] text-slate-400 ml-2">{t('잔여')}: <b className="text-slate-600 dark:text-neutral-300">{remaining}</b> / {t('주문')}: {total}</span>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <label className="text-[11px] text-slate-500">{t('출하')}:</label>
                                  <input type="number" min={0} max={remaining} value={remaining === 0 ? 0 : inputQty} disabled={remaining === 0 || submittingId === order.id} onChange={(e) => handleQtyChange(order.id, itemKey, parseInt(e.target.value, 10) || 0, remaining)} className="w-16 border border-slate-200 dark:border-neutral-600 dark:bg-neutral-800 rounded px-2 py-1 text-right text-xs font-mono disabled:opacity-50" />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    <button onClick={() => handleProcessShipment(order)} disabled={submittingId === order.id} className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg shadow transition flex items-center justify-center gap-2 disabled:opacity-50">
                      <PackageCheck className="w-4 h-4" />{submittingId === order.id ? t('처리 중...') : t('1-클릭 출하 확정')}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <div className="space-y-4 pt-6">
          <h2 className="text-lg font-bold text-slate-700 dark:text-neutral-300 flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-500" />{t('최근 출하 완료 이력')} ({asn.rows.length})
          </h2>
          <ShipmentAsnTable rows={asn.rows} loading={asn.loading} error={asn.error} onSent={asn.reload} />
        </div>
      </div>
    </div>
  );
}
