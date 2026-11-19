"use client";

import React, { useState } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { Plus, Edit2, Trash2 } from "lucide-react";
import { v2Mutate } from "@/lib/v2/client";
import { getGradeBadgeStyle } from "./crmCustomer.logic";
import { CrmCustomerModal } from "./CrmCustomerModal";

function readCustomer(c: any) {
  return {
    id: c.id,
    customer_code: c.customer_code || c.party_code || `PT-${String(c.id).slice(0, 6)}`,
    customer_name: c.customer_name || c.legal_name || c.trade_name || "",
    business_number: c.business_number || c.tax_number || "",
    contact_person: c.contact_person || c.contact_name || "",
    customer_grade: c.customer_grade || "C",
    retention_until: c.retention_until,
    status: c.status || "ACTIVE",
    row_version: c.row_version,
  };
}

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

  const handleOpenCreate = () => { setSelectedCustomer(null); setModalOpen(true); };
  const handleOpenEdit = (cust: any) => { setSelectedCustomer(cust); setModalOpen(true); };

  const handleDelete = async (id: string) => {
    if (!window.confirm(t("정말 이 고객사를 삭제하시겠습니까?"))) return;
    setDeletingId(id);
    try {
      await v2Mutate(`/api/v2/r/parties/${id}/cancel`, { method: "POST", body: JSON.stringify({ reason: "고객사 삭제" }) });
      toast.success(t("고객사가 성공적으로 삭제되었습니다."));
      onRefresh?.();
    } catch (err: any) {
      toast.error(err.message || t("고객사 삭제 실패"));
    } finally { setDeletingId(null); }
  };

  const normalizedCustomers = customers.map(readCustomer);
  const showActionCol = canWrite || isMasterOrAdmin;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div />
        {canWrite && (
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
                  {t("등록된 고객사가 없습니다.")}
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
                        <div className="flex items-center justify-end gap-1">
                          <button type="button" onClick={() => handleOpenEdit(cust)} className="p-1 text-neutral-500 hover:text-indigo-600 dark:hover:text-indigo-400 rounded transition" title={t("수정")}>
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button type="button" disabled={deletingId === cust.id} onClick={() => handleDelete(cust.id)} className="p-1 text-neutral-500 hover:text-rose-600 dark:hover:text-rose-400 rounded transition disabled:opacity-50" title={t("삭제")}>
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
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
