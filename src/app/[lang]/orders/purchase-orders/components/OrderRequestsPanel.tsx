"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { useClientsData } from "@/hooks/clients/useClientsData";
import { hasPermission } from "@/utils/permissions";
import ModalPortal from "@/components/common/ModalPortal";
import { kstDateStringAfterDays, toKstDateString } from "@/lib/kst";
import { toast } from "sonner";
import { useConfirm } from "@/components/common/confirm/useConfirm";
import { X, RefreshCw } from "lucide-react";
import { v2AuthFetch } from '@/lib/v2/authFetch';

const STATUS_FILTERS = ["PENDING", "CONVERTED", "REJECTED", "CANCELED", "ALL"] as const;

export default function OrderRequestsPanel() {
  const { t } = useLanguage();
  const confirm = useConfirm();
  const { appUser } = useAuth();
  const { serverClients } = useClientsData({ company_code: appUser?.company_code });
  const isAdmin = appUser?.role === "master" || appUser?.role === "admin" || hasPermission(appUser as any, "canManageWarehouse");
  const [requests, setRequests] = useState<any[]>([]), [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>("PENDING"), [selectedReq, setSelectedReq] = useState<any | null>(null);
  const [modalType, setModalType] = useState<"convert" | "reject" | null>(null), [vendorId, setVendorId] = useState("");
  const [expectedDate, setExpectedDate] = useState(() => kstDateStringAfterDays(7)), [rejectReason, setRejectReason] = useState(""), [submitting, setSubmitting] = useState(false);

  const STATUS_MAP: Record<string, string> = {
    PENDING: t('PENDING'), CONVERTED: t('CONVERTED'), REJECTED: t('REJECTED'), CANCELED: t('CANCELED'), ALL: t('ALL'),
  };
  const statusLabel = (s: string) => STATUS_MAP[s] || s;

  const fetchRequests = useCallback(async () => {
    setLoading(true);
    try {
      const v2Url = statusFilter === "ALL" ? "/api/v2/r/purchase-recommendation-queues" : `/api/v2/r/purchase-recommendation-queues?status=${statusFilter}`;
      const res = await v2AuthFetch(v2Url);
      if (res.ok) {
        const data = await res.json();
        const rows = (data.rows || []).map((r: any) => ({
          id: r.id, item_id: r.item_id, item_name: r.item_name || r.item_id,
          quantity: r.recommended_quantity ?? r.quantity ?? 0, unit: r.unit || '개',
          manager_name: r.manager_name, created_by: r.created_by,
          client_name: r.recommended_supplier_id || r.client_name,
          created_at: r.requirement_date || r.created_at, status: r.status,
        }));
        setRequests(rows); return;
      }
      const legacyUrl = statusFilter === "ALL" ? "/api/inventory/orders/requests" : `/api/inventory/orders/requests?status=${statusFilter}`;
      const legacyRes = await fetch(legacyUrl);
      if (legacyRes.ok) { const data = await legacyRes.json(); setRequests(data.requests || []); }
    } finally { setLoading(false); }
  }, [statusFilter]);

  useEffect(() => { fetchRequests(); }, [fetchRequests]);

  const handleCancel = async (id: string) => {
    if (!(await confirm({ message: t("발주 요청을 취소하시겠습니까?"), danger: true }))) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/inventory/orders/requests/${id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "cancel" }),
      });
      if (res.ok) { toast.success(t("발주 요청이 취소되었습니다.")); fetchRequests(); }
      else { const d = await res.json(); toast.error(d.error || t("취소 처리에 실패했습니다.")); }
    } finally { setSubmitting(false); }
  };

  const handleConvertSubmit = async () => {
    if (!selectedReq) return;
    if (!vendorId) { toast.error(t("거래처를 선택해주세요.")); return; }
    if (!expectedDate) { toast.error(t("입고 예정일을 입력해주세요.")); return; }
    setSubmitting(true);
    try {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(selectedReq.id);
      let res: Response;
      if (isUuid) {
        res = await v2AuthFetch('/api/v2/purchasing/requisitions/from-shortage', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Idempotency-Key': `idem-req-${selectedReq.id}` },
          body: JSON.stringify({ recommendation_ids: [selectedReq.id], request_date: expectedDate, title: `${selectedReq.item_name || '품목'} 발주 전환` }),
        });
      } else {
        res = await fetch(`/api/inventory/orders/requests/${selectedReq.id}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "convert", vendorId, expectedDate }),
        });
      }
      const data = await res.json();
      if (res.status === 409 && data.error === "CONVERT_UNCERTAIN") {
        toast.error(data.message || t("이전 전환 시도에서 발주서가 이미 만들어졌을 수 있습니다. 발주 목록을 확인하세요."));
        setModalType(null); fetchRequests(); return;
      }
      if (res.ok || res.status === 201) { toast.success(t("발주서로 전환되었습니다.")); setModalType(null); fetchRequests(); }
      else { toast.error(data.error?.message || data.error || t("전환 처리에 실패했습니다.")); }
    } finally { setSubmitting(false); }
  };

  const handleRejectSubmit = async () => {
    if (!selectedReq) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/inventory/orders/requests/${selectedReq.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reject", reason: rejectReason }),
      });
      if (res.ok) {
        toast.success(t("발주 요청이 거절되었습니다."));
        setModalType(null); setRejectReason(""); fetchRequests();
      } else { const d = await res.json(); toast.error(d.error || t("거절 처리에 실패했습니다.")); }
    } finally { setSubmitting(false); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-4 shadow-sm">
        <div className="flex items-center gap-1.5 flex-wrap">
          {STATUS_FILTERS.map((s) => (
            <button key={s} type="button" onClick={() => setStatusFilter(s)} className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${statusFilter === s ? "bg-blue-600 text-white shadow-md shadow-blue-500/20" : "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200"}`}>{statusLabel(s)}</button>
          ))}
        </div>
        <button type="button" onClick={fetchRequests} disabled={loading} className="p-2 rounded-xl border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-300">
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-neutral-50 dark:bg-neutral-800/50 text-neutral-500 border-b border-neutral-200 dark:border-neutral-800 text-xs">
              <tr>
                <th className="p-4">{t('품목')}</th><th className="p-4">{t('수량')}</th><th className="p-4">{t('요청자')}</th><th className="p-4">{t('요청 거래처')}</th><th className="p-4">{t('요청일')}</th><th className="p-4">{t('상태')}</th><th className="p-4 text-right">{t('작업')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {requests.length === 0 ? (
                <tr><td colSpan={7} className="p-12 text-center text-neutral-400">{t('요청 목록이 없습니다.')}</td></tr>
              ) : requests.map((item) => (
                <tr key={item.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/30">
                  <td className="p-4 font-semibold">{item.item_name} {item.sku_code ? `(${item.sku_code})` : ''}</td>
                  <td className="p-4">{item.quantity} {item.unit}</td>
                  <td className="p-4">{item.manager_name || item.created_by || '-'}</td>
                  <td className="p-4 text-neutral-500">{item.client_name || '-'}</td>
                  <td className="p-4 text-xs text-neutral-500">{item.created_at ? toKstDateString(new Date(item.created_at)) : '-'}</td>
                  <td className="p-4"><span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-neutral-100 dark:bg-neutral-800">{statusLabel(item.status)}</span></td>
                  <td className="p-4 text-right space-x-2">
                    {item.status === 'PENDING' && isAdmin && (
                      <>
                        <button type="button" disabled={submitting} onClick={() => { setSelectedReq(item); setExpectedDate(kstDateStringAfterDays(7)); setModalType('convert'); }} className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold disabled:opacity-50">{t('발주 전환')}</button>
                        <button type="button" disabled={submitting} onClick={() => { setSelectedReq(item); setRejectReason(''); setModalType('reject'); }} className="px-3 py-1 bg-red-100 hover:bg-red-200 text-red-600 rounded-lg text-xs font-bold disabled:opacity-50">{t('거절')}</button>
                      </>
                    )}
                    {item.status === 'PENDING' && ((Boolean(appUser?.member_id) && appUser?.member_id === item.created_by) || isAdmin) && (
                      <button type="button" disabled={submitting} onClick={() => handleCancel(item.id)} className="px-3 py-1 bg-neutral-100 hover:bg-neutral-200 text-neutral-600 rounded-lg text-xs font-bold disabled:opacity-50">{t('취소')}</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {modalType === "convert" && selectedReq && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="bg-white dark:bg-neutral-900 rounded-3xl p-6 max-w-md w-full shadow-2xl border border-neutral-200 dark:border-neutral-800 space-y-4">
              <div className="flex items-center justify-between"><h3 className="font-bold text-lg">{t('발주 전환')}</h3><button type="button" onClick={() => setModalType(null)}><X className="w-5 h-5" /></button></div>
              <div className="text-sm bg-neutral-50 dark:bg-neutral-800/50 p-3 rounded-xl space-y-1">
                <div><span className="text-neutral-500">{t('품목')}: </span><span className="font-semibold">{selectedReq.item_name} ({selectedReq.quantity} {selectedReq.unit})</span></div>
                <div><span className="text-neutral-500">{t('요청 거래처 메모')}: </span><span>{selectedReq.client_name || '-'}</span></div>
              </div>
              <div><label className="block text-xs font-bold text-neutral-500 mb-1">{t('거래처 선택')}</label><select value={vendorId} onChange={(e) => setVendorId(e.target.value)} className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-transparent text-sm"><option value="">{t('거래처 선택')}</option>{serverClients.map((c) => (<option key={c.id} value={c.id}>{c.client_name}</option>))}</select></div>
              <div><label className="block text-xs font-bold text-neutral-500 mb-1">{t('입고 예정일')}</label><input type="date" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-transparent text-sm" /></div>
              <div className="flex gap-2 justify-end pt-2"><button type="button" onClick={() => setModalType(null)} className="px-4 py-2 rounded-xl text-sm font-bold bg-neutral-100 dark:bg-neutral-800">{t('취소')}</button><button type="button" disabled={submitting} onClick={handleConvertSubmit} className="px-4 py-2 rounded-xl text-sm font-bold bg-blue-600 text-white disabled:opacity-50">{submitting ? t('처리 중...') : t('발주 전환')}</button></div>
            </div>
          </div>
        </ModalPortal>
      )}

      {modalType === "reject" && selectedReq && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="bg-white dark:bg-neutral-900 rounded-3xl p-6 max-w-md w-full shadow-2xl border border-neutral-200 dark:border-neutral-800 space-y-4">
              <div className="flex items-center justify-between"><h3 className="font-bold text-lg">{t('발주 요청 거절')}</h3><button type="button" onClick={() => setModalType(null)}><X className="w-5 h-5" /></button></div>
              <div><label className="block text-xs font-bold text-neutral-500 mb-1">{t('거절 사유')}</label><textarea value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder={t('거절 사유를 입력하세요')} rows={3} className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-transparent text-sm" /></div>
              <div className="flex gap-2 justify-end pt-2"><button type="button" onClick={() => setModalType(null)} className="px-4 py-2 rounded-xl text-sm font-bold bg-neutral-100 dark:bg-neutral-800">{t('취소')}</button><button type="button" disabled={submitting} onClick={handleRejectSubmit} className="px-4 py-2 rounded-xl text-sm font-bold bg-red-600 text-white disabled:opacity-50">{submitting ? t('처리 중...') : t('거절')}</button></div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
