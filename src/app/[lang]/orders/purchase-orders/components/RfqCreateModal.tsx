"use client";

import React, { useState } from "react";
import { X, Building2 } from "lucide-react";
import ModalPortal from "@/components/common/ModalPortal";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { useClientsData } from "@/hooks/clients/useClientsData";
import { kstDateStringAfterDays } from "@/lib/kst";
import { toast } from "sonner";
import type { PurchaseRequestRecord } from "@/app/[lang]/orders/request/components/useRequisitions";
import type { CreateRfqInput } from "@/lib/purchase/rfq.schema";

interface RfqCreateModalProps {
  isOpen: boolean;
  approvedPrs: PurchaseRequestRecord[];
  onClose: () => void;
  onCreate: (payload: CreateRfqInput) => Promise<boolean>;
}

export default function RfqCreateModal({
  isOpen,
  approvedPrs,
  onClose,
  onCreate,
}: RfqCreateModalProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const { serverClients } = useClientsData({ company_code: appUser?.company_code });

  const [prId, setPrId] = useState("");
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState(() => kstDateStringAfterDays(7));
  const [selectedVendorIds, setSelectedVendorIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const toggleVendor = (id: string) => {
    setSelectedVendorIds((prev) =>
      prev.includes(id) ? prev.filter((v) => v !== id) : prev.length < 10 ? [...prev, id] : prev
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prId) {
      toast.error(t("구매요청서를 선택하세요."));
      return;
    }
    if (selectedVendorIds.length < 2) {
      toast.error(t("최소 2곳 이상의 견적 요청 거래처를 선택하세요."));
      return;
    }
    if (selectedVendorIds.length > 10) {
      toast.error(t("거래처는 최대 10곳까지만 선택할 수 있습니다."));
      return;
    }

    const vendors = selectedVendorIds.map((vId) => {
      const c = serverClients.find((cli) => cli.id === vId);
      return {
        vendor_id: vId,
        vendor_name: c?.client_name || (c as any)?.name || vId,
      };
    });

    setSubmitting(true);
    try {
      const ok = await onCreate({
        pr_id: prId,
        title: title.trim() || undefined,
        due_date: dueDate,
        vendors,
      });
      if (ok) onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="bg-white dark:bg-neutral-900 rounded-3xl p-6 w-full max-w-xl max-h-[90vh] overflow-y-auto border border-neutral-200 dark:border-neutral-800 shadow-xl">
          <div className="flex justify-between items-center mb-5 pb-3 border-b border-neutral-100 dark:border-neutral-800">
            <h3 className="font-bold text-lg text-neutral-800 dark:text-neutral-100">{t("신규 RFQ (견적요청서) 생성")}</h3>
            <button type="button" onClick={onClose} className="p-1 rounded-lg text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800">
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            <div>
              <label className="block font-semibold text-neutral-600 dark:text-neutral-400 mb-1">{t("승인된 구매요청서 선택")}</label>
              <select value={prId} required onChange={(e) => setPrId(e.target.value)} className="w-full py-2 px-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-800 text-sm">
                <option value="">{t("구매요청서 선택")}</option>
                {approvedPrs.map((pr) => (
                  <option key={pr.id} value={pr.id}>
                    [{pr.pr_number || pr.id.slice(0, 8)}] {pr.title} ({(pr.items || []).length}{t("품목")})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-neutral-600 dark:text-neutral-400 mb-1">{t("RFQ 제목 (선택)")}</label>
                <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("미입력 시 구매요청서 제목 사용")} className="w-full py-2 px-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm" />
              </div>
              <div>
                <label className="block font-semibold text-neutral-600 dark:text-neutral-400 mb-1">{t("견적 마감일자")}</label>
                <input type="date" required value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="w-full py-2 px-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm" />
              </div>
            </div>

            <div>
              <div className="flex justify-between items-center mb-1.5">
                <label className="font-semibold text-neutral-600 dark:text-neutral-400">
                  {t("견적 요청 거래처 선택")} ({selectedVendorIds.length}/10{t("곳")})
                </label>
                <span className="text-[11px] text-blue-600">{t("최소 2곳 이상 필수")}</span>
              </div>
              <div className="max-h-48 overflow-y-auto space-y-1.5 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-2.5 bg-neutral-50/50 dark:bg-neutral-800/30">
                {serverClients.length === 0 ? (
                  <p className="text-neutral-400 text-center py-4">{t("등록된 거래처가 없습니다.")}</p>
                ) : (
                  serverClients.map((c) => {
                    const checked = selectedVendorIds.includes(c.id);
                    return (
                      <label key={c.id} className="flex items-center gap-2.5 p-2 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer">
                        <input type="checkbox" checked={checked} onChange={() => toggleVendor(c.id)} className="rounded border-neutral-300 text-blue-600" />
                        <Building2 className="w-3.5 h-3.5 text-neutral-400" />
                        <span className="font-medium text-neutral-800 dark:text-neutral-200">{c.client_name || (c as any).name || c.id}</span>
                      </label>
                    );
                  })
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-4 border-t border-neutral-100 dark:border-neutral-800">
              <button type="button" onClick={onClose} disabled={submitting} className="px-4 py-2 rounded-xl text-xs font-semibold text-neutral-600 dark:text-neutral-400 bg-neutral-100 dark:bg-neutral-800">
                {t("취소")}
              </button>
              <button type="submit" disabled={submitting} className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50">
                {submitting ? t("생성 중...") : t("RFQ 생성")}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
