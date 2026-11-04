"use client";

import React, { useState } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from "sonner";
import { maskPhoneNumber, maskEmail } from "@/lib/security/masking";

interface CrmLeadsTabProps {
  leads: any[];
  canWrite?: boolean;
  onRefresh?: () => void;
}

export function CrmLeadsTab({ leads, canWrite = false, onRefresh }: CrmLeadsTabProps) {
  const { t } = useLanguage();
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleStatusChange = async (leadId: string, newStatus: string) => {
    setBusyId(leadId);
    try {
      const res = await fetch(`/api/sales/crm/leads/${leadId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || t("상태 변경 실패"));
      }
      toast.success(t("리드 상태가 변경되었습니다."));
      onRefresh?.();
    } catch (err: any) {
      toast.error(err.message || t("상태 변경 실패"));
    } finally {
      setBusyId(null);
    }
  };

  const handleConvert = async (leadId: string) => {
    if (!window.confirm(t("이 리드를 고객사로 전환하시겠습니까?"))) {
      return;
    }
    setBusyId(leadId);
    try {
      const res = await fetch(`/api/sales/crm/leads/${leadId}?action=convert`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || t("고객 전환 실패"));
      }
      toast.success(
        data.alreadyConverted
          ? t("이미 전환된 리드입니다.")
          : t("고객사로 성공적으로 전환되었습니다.")
      );
      onRefresh?.();
    } catch (err: any) {
      toast.error(err.message || t("고객 전환 실패"));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (leadId: string) => {
    if (!window.confirm(t("정말 이 리드를 삭제하시겠습니까?"))) {
      return;
    }
    setBusyId(leadId);
    try {
      const res = await fetch(`/api/sales/crm/leads/${leadId}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || t("리드 삭제 실패"));
      }
      toast.success(t("리드가 성공적으로 삭제되었습니다."));
      onRefresh?.();
    } catch (err: any) {
      toast.error(err.message || t("리드 삭제 실패"));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden shadow-sm">
      <div className="overflow-x-auto"><table className="w-full text-left text-xs">
        <thead className="bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300">
          <tr>
            <th className="p-3">{t("리드 번호")}</th>
            <th className="p-3">{t("기업명")}</th>
            <th className="p-3">{t("담당자")}</th>
            <th className="p-3">{t("연락처")}</th>
            <th className="p-3">{t("관심 품목")}</th>
            <th className="p-3">{t("예상 예산")}</th>
            <th className="p-3">{t("상태")}</th>
            {canWrite && <th className="p-3 text-right">{t("작업")}</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
          {leads.length === 0 ? (
            <tr>
              <td colSpan={canWrite ? 8 : 7} className="p-6 text-center text-neutral-400">
                {t("등록된 리드가 없습니다.")}
              </td>
            </tr>
          ) : (
            leads.map((lead) => {
              const isBusy = busyId === lead.id;
              return (
                <tr key={lead.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40 transition">
                  <td className="p-3 font-mono font-bold text-indigo-600 dark:text-indigo-400">
                    {lead.lead_number}
                  </td>
                  <td className="p-3 font-semibold">{lead.company_name}</td>
                  <td className="p-3">{lead.contact_name}</td>
                  <td className="p-3 font-mono">
                    {lead.contact_phone
                      ? maskPhoneNumber(lead.contact_phone)
                      : lead.contact_email
                      ? maskEmail(lead.contact_email)
                      : "-"}
                  </td>
                  <td className="p-3">{lead.interest_item || "-"}</td>
                  <td className="p-3 font-mono font-semibold">
                    {(lead.estimated_budget || 0).toLocaleString()}{t('원')}
                  </td>
                  <td className="p-3">
                    {canWrite && lead.status !== "CONVERTED" ? (
                      <select
                        value={lead.status || "NEW"}
                        disabled={isBusy}
                        onChange={(e) => handleStatusChange(lead.id, e.target.value)}
                        className="px-2 py-1 text-xs font-semibold rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 disabled:opacity-50"
                      >
                        <option value="NEW">NEW</option>
                        <option value="CONTACTED">CONTACTED</option>
                        <option value="QUALIFIED">QUALIFIED</option>
                        <option value="LOST">LOST</option>
                      </select>
                    ) : (
                      <span className="px-2 py-0.5 text-[10px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 rounded">
                        {lead.status}
                      </span>
                    )}
                  </td>
                  {canWrite && (
                    <td className="p-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {lead.status === "CONVERTED" ? (
                          <span className="px-2 py-1 text-xs text-neutral-400 font-medium">
                            {t("전환됨")}
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleConvert(lead.id)}
                            className="px-2 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:hover:bg-indigo-900 dark:text-indigo-300 text-xs font-medium rounded transition disabled:opacity-50"
                          >
                            {t("고객 전환")}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDelete(lead.id)}
                          className="px-2 py-1 text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 text-xs font-medium rounded transition disabled:opacity-50"
                        >
                          {t("삭제")}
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
  );
}
