"use client";

import React, { useState, useEffect } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { apiFetch } from "@/lib/apiClient";
import { toast } from "sonner";
import { Plus, Edit2, Trash2 } from "lucide-react";
import { readCustomer } from "@/app/api/sales/crm/customers/crmCustomerSchema";
import { getGradeBadgeStyle } from "./crmCustomer.logic";
import { CrmCustomerModal } from "./CrmCustomerModal";

interface CrmCustomersTabProps {
  customers: any[];
  canWrite?: boolean;
  onRefresh?: () => void;
}

export function CrmCustomersTab({ customers, canWrite = false, onRefresh }: CrmCustomersTabProps) {
  const { t } = useLanguage(), { appUser } = useAuth();
  const role = (appUser?.role || "").toLowerCase();
  const isMasterOrAdmin = role === "master" || role === "admin";

  const [modalOpen, setModalOpen] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<any | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [showDeleted, setShowDeleted] = useState(false);
  const [deletedCustomers, setDeletedCustomers] = useState<any[]>([]);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const fetchDeletedCustomers = async () => {
    try {
      const res = await apiFetch("/api/sales/crm/customers?deleted=1");
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || "Failed"); }
      const data = await res.json();
      setDeletedCustomers(data.customers || []);
    } catch (err: any) {
      toast.error(err.message || "Failed");
    }
  };

  useEffect(() => {
    if (showDeleted && isMasterOrAdmin) fetchDeletedCustomers();
  }, [showDeleted, isMasterOrAdmin]);

  const handleOpenCreate = () => { setSelectedCustomer(null); setModalOpen(true); };
  const handleOpenEdit = (cust: any) => { setSelectedCustomer(cust); setModalOpen(true); };

  const handleDelete = async (id: string) => {
    if (!window.confirm(t("정말 이 고객사를 삭제하시겠습니까?"))) return;
    setDeletingId(id);
    try {
      const res = await fetch(`/api/sales/crm/customers/${id}`, { method: "DELETE" });
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || t("고객사 삭제 실패")); }
      toast.success(t("고객사가 성공적으로 삭제되었습니다."));
      onRefresh?.();
    } catch (err: any) {
      toast.error(err.message || t("고객사 삭제 실패"));
    } finally { setDeletingId(null); }
  };

  const handleRestore = async (id: string) => {
    if (!window.confirm(t("crm.restoreConfirm") || "이 고객사를 다시 목록에 표시할까요?")) return;
    setRestoringId(id);
    try {
      const res = await apiFetch(`/api/sales/crm/customers/${id}?action=restore`, { method: "POST" });
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || (t("crm.restore") || "복구 실패")); }
      toast.success(t("crm.restore") || "복구");
      await fetchDeletedCustomers();
      onRefresh?.();
    } catch (err: any) {
      toast.error(err.message || (t("crm.restore") || "복구 실패"));
    } finally { setRestoringId(null); }
  };

  const displayedList = showDeleted && isMasterOrAdmin ? deletedCustomers : customers;
  const normalizedCustomers = displayedList.map(readCustomer);
  const showActionCol = (showDeleted && isMasterOrAdmin) || (!showDeleted && canWrite);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          {isMasterOrAdmin && (
            <label className="inline-flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-300 cursor-pointer select-none">
              <input type="checkbox" checked={showDeleted} onChange={(e) => setShowDeleted(e.target.checked)} className="rounded border-neutral-300 text-indigo-600 focus:ring-indigo-500 w-3.5 h-3.5" />
              <span>{t("crm.showDeleted") || "숨긴 고객사 보기"}</span>
            </label>
          )}
        </div>
        {canWrite && !showDeleted && (
          <button type="button" onClick={handleOpenCreate} className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg shadow-sm transition">
            <Plus className="w-3.5 h-3.5" />
            {t("고객사 등록")}
          </button>
        )}
      </div>

      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto"><table className="w-full text-left text-xs">
          <thead className="bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300">
            <tr>
              <th className="p-3">{t("고객 코드")}</th>
              <th className="p-3">{t("고객사명")}</th>
              <th className="p-3">{t("사업자등록번호")}</th>
              <th className="p-3">{t("담당자")}</th>
              <th className="p-3">{t("등급")}</th>
              <th className="p-3">{t("PII 법정보존기한")}</th>
              <th className="p-3">{t("상태")}</th>
              {showActionCol && <th className="p-3 text-right">{t("관리")}</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {normalizedCustomers.length === 0 ? (
              <tr>
                <td colSpan={showActionCol ? 8 : 7} className="p-6 text-center text-neutral-400">
                  {showDeleted && isMasterOrAdmin ? (t("crm.noDeleted") || "숨긴 고객사가 없습니다") : t("등록된 고객사가 없습니다.")}
                </td>
              </tr>
            ) : (
              normalizedCustomers.map((cust) => {
                const gradeBadge = getGradeBadgeStyle(cust.customer_grade);
                return (
                  <tr key={cust.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40 transition">
                    <td className="p-3 font-mono font-bold text-indigo-600 dark:text-indigo-400">{cust.customer_code || "-"}</td>
                    <td className="p-3 font-semibold">{cust.customer_name}</td>
                    <td className="p-3 font-mono">{cust.business_number || "-"}</td>
                    <td className="p-3">{cust.contact_person || "-"}</td>
                    <td className="p-3">
                      <span className={`px-2 py-0.5 text-[10px] font-semibold rounded ${gradeBadge.className}`}>{gradeBadge.label}</span>
                    </td>
                    <td className="p-3 text-[11px] text-neutral-500 font-mono">
                      {cust.retention_until ? String(cust.retention_until).slice(0, 10) : t("5년 법정보관")}
                    </td>
                    <td className="p-3">
                      <span className={`px-2 py-0.5 text-[10px] font-semibold rounded ${cust.status === "ACTIVE" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400"}`}>
                        {cust.status === "ACTIVE" ? t("활성") : t("비활성")}
                      </span>
                    </td>
                    {showActionCol && (
                      <td className="p-3 text-right">
                        {showDeleted && isMasterOrAdmin ? (
                          <button type="button" disabled={restoringId === cust.id} onClick={() => handleRestore(cust.id)} className="px-2.5 py-1 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300 border border-indigo-200 dark:border-indigo-800 rounded hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition disabled:opacity-50">
                            {t("crm.restore") || "복구"}
                          </button>
                        ) : (
                          <div className="flex items-center justify-end gap-1">
                            <button type="button" onClick={() => handleOpenEdit(cust)} className="p-1 text-neutral-500 hover:text-indigo-600 dark:hover:text-indigo-400 rounded transition" title={t("수정")}>
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button type="button" disabled={deletingId === cust.id} onClick={() => handleDelete(cust.id)} className="p-1 text-neutral-500 hover:text-rose-600 dark:hover:text-rose-400 rounded transition disabled:opacity-50" title={t("삭제")}>
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table></div>
      </div>

      <CrmCustomerModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        customer={selectedCustomer}
        onSaved={() => onRefresh?.()}
      />
    </div>
  );
}
