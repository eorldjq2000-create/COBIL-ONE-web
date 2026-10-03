"use client";
import React, { useState, useEffect, useRef } from 'react';
import { PackageCheck, Truck, CheckCircle2, AlertCircle } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";
import { useApiClient } from "@/lib/apiClient";
import { useAuth } from "@/contexts/AuthContext";
import { db } from "@/lib/firebase";
import { collection, query, where, getDocs } from "firebase/firestore";
import { toast } from 'sonner';

interface SalesShipmentFrameProps { salesOrders: any[]; canWrite: boolean; onRefresh?: () => void; }
export default function SalesShipmentFrame({ salesOrders, canWrite, onRefresh }: SalesShipmentFrameProps) {
  const { t } = useLanguage(), { appUser } = useAuth(), apiFetch = useApiClient();
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [warehouses, setWarehouses] = useState<{ id: string; name: string }[]>([]);
  const [selectedWarehouseId, setSelectedWarehouseId] = useState("");
  const [lineQtys, setLineQtys] = useState<Record<string, Record<string, number>>>({});
  const orderKeysRef = useRef<Record<string, string>>({});
  const orderLinesHashRef = useRef<Record<string, string>>({});
  useEffect(() => {
    const cc = appUser?.company_code;
    if (!cc) return;
    getDocs(query(collection(db, "Companies", cc, "Inventory_Lists"), where("is_deleted", "==", false)))
      .then((snap) => setWarehouses(snap.docs.map((d) => ({ id: d.id, name: `[${d.data().branch_id || "공통"}] ${d.data().list_name || d.data().name || d.id}` }))))
      .catch(console.error);
  }, [appUser]);
  const pendingOrders = salesOrders.filter(o => !['SHIPPED', 'CANCELED', 'CANCELLED', 'REJECTED'].includes(o.status));
  const shippedOrders = salesOrders.filter(o => o.status === 'SHIPPED');
  const handleQtyChange = (orderId: string, itemKey: string, val: number, maxQty: number) => {
    const clamped = Math.max(0, Math.min(maxQty, Math.floor(val)));
    setLineQtys(prev => ({ ...prev, [orderId]: { ...(prev[orderId] || {}), [itemKey]: isNaN(clamped) ? 0 : clamped } }));
  };
  const handleProcessShipment = async (order: any) => {
    if (!canWrite) return toast.error(t('출하 처리 권한이 없습니다.'));
    if (!selectedWarehouseId) return toast.error(t('창고를 선택해주세요.'));
    const orderItems = Array.isArray(order.items) ? order.items : [];
    let lines: { item_key: string; qty: number }[] | undefined = undefined;
    if (orderItems.length > 0) {
      const builtLines: { item_key: string; qty: number }[] = [];
      for (let idx = 0; idx < orderItems.length; idx++) {
        const item = orderItems[idx], itemKey = String(item.item_id || item.docId || idx);
        const remaining = Math.max(0, (Number(item.quantity ?? item.qty) || 0) - (Number(item.shipped_qty) || 0));
        if (remaining <= 0) continue;
        const q = lineQtys[order.id]?.[itemKey] ?? remaining;
        if (q > 0) builtLines.push({ item_key: itemKey, qty: q });
      }
      if (builtLines.length === 0) return toast.error(t('출하할 수량을 1개 이상 입력해주세요.'));
      lines = builtLines;
    }
    const orderId = order.id;
    const linesKey = JSON.stringify(lines ?? []);
    if (!orderKeysRef.current[orderId] || orderLinesHashRef.current[orderId] !== linesKey) {
      orderKeysRef.current[orderId] = crypto.randomUUID();
      orderLinesHashRef.current[orderId] = linesKey;
    }
    const idemKey = orderKeysRef.current[orderId];
    setSubmittingId(order.id);
    try {
      const payload = {
        salesOrderId: order.id, clientName: order.client, branchId: order.branch_id,
        warehouseId: selectedWarehouseId, totalAmount: order.amount, lines,
      };
      const res = await apiFetch('/api/logistics/shipments', {
        method: 'POST',
        headers: { 'Idempotency-Key': idemKey },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t('출하 처리 중 오류가 발생했습니다.'));
      delete orderKeysRef.current[orderId];
      delete orderLinesHashRef.current[orderId];
      toast.success(t('성공적으로 출하 처리되었습니다.'));
      if (onRefresh) onRefresh();
    } catch (err: any) {
      toast.error(err.message || t('출하 처리 실패'));
    } finally { setSubmittingId(null); }
  };
  const handleEdiDownload = async (orderId: string) => {
    try {
      const res = await apiFetch('/api/scm/edi856/sftp', { method: 'POST', body: JSON.stringify({ orderId }) });
      const data = await res.json();
      if (!res.ok || !data.success) return toast.error(data.error || 'EDI 856 처리 실패');
      if (data.mode === 'auto') return toast.success(t('거래처 SFTP로 자동 전송되었습니다.'));
      const blob = new Blob([data.ediText], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = `EDI856_ASN_${orderId}.edi`; a.click();
      URL.revokeObjectURL(url);
      toast.success(t('ASN 파일이 다운로드되었습니다.'));
    } catch (err: any) { toast.error(err.message || 'EDI 856 요청 실패'); }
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
                      <span className="text-base font-bold text-blue-600">₩{(order.amount || 0).toLocaleString()}</span>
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
            <CheckCircle2 className="w-5 h-5 text-emerald-500" />{t('최근 출하 완료 이력')} ({shippedOrders.length})
          </h2>
          <div className="bg-white dark:bg-neutral-800 rounded-xl border border-slate-200 dark:border-neutral-700 overflow-hidden">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-100 dark:bg-neutral-900/50 text-slate-600 dark:text-neutral-400 border-b border-slate-200 dark:border-neutral-700">
                <tr><th className="p-4">{t('수주명')}</th><th className="p-4">{t('거래처')}</th><th className="p-4">{t('금액')}</th><th className="p-4">{t('상태')}</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-neutral-700">
                {shippedOrders.slice(0, 5).map((order) => (
                  <tr key={order.id} className="hover:bg-slate-50 dark:hover:bg-neutral-750">
                    <td className="p-4 font-medium text-slate-800 dark:text-white">{order.title}</td>
                    <td className="p-4 text-slate-600 dark:text-neutral-400">{order.client}</td>
                    <td className="p-4 font-semibold text-slate-800 dark:text-white">₩{(order.amount || 0).toLocaleString()}</td>
                    <td className="p-4 flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300">
                        <CheckCircle2 className="w-3.5 h-3.5" />{t('출하 완료')}
                      </span>
                      <button onClick={() => handleEdiDownload(order.id)} className="px-2 py-1 text-[11px] font-bold bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950 dark:hover:bg-indigo-900 text-indigo-600 dark:text-indigo-400 rounded border border-indigo-200 dark:border-indigo-800 transition">EDI 856 받기</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
