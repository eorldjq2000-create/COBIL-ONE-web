"use client";

import React, { useState } from "react";
import Link from "next/navigation";
import { Plus, RefreshCw, FileText, CheckCircle2, ExternalLink } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { hasPermission } from "@/utils/permissions";
import { useRequisitions, type PurchaseRequestRecord } from "./useRequisitions";
import {
  getRequisitionStatusBadge,
  canSubmit,
  canCancel,
  copyForResubmit,
} from "./requisition.logic";
import RequisitionFormModal from "./RequisitionFormModal";
import type { CreatePurchaseRequestInput } from "@/lib/purchase/purchaseRequest.schema";
import { useConfirm } from "@/components/common/confirm/useConfirm";

export default function RequisitionContent() {
  const { t, lang } = useLanguage();
  const confirm = useConfirm();
  const { appUser } = useAuth();
  const { requisitions, loading, refresh, createRequisition, submitRequisition, cancelRequisition } = useRequisitions();

  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [modalOpen, setModalOpen] = useState(false);
  const [initialData, setInitialData] = useState<CreatePurchaseRequestInput | null>(null);

  const filtered = requisitions.filter((pr) => {
    if (statusFilter === "ALL") return true;
    const eff = (pr.effective_status || pr.status || "").toUpperCase();
    if (statusFilter === "CANCELED") return eff === "CANCELED" || eff === "CANCELLED";
    if (statusFilter === "PENDING_APPROVAL") return eff === "PENDING_APPROVAL" || eff === "SUBMITTED" || eff === "PENDING";
    return eff === statusFilter;
  });

  const handleOpenNew = () => {
    setInitialData(null);
    setModalOpen(true);
  };

  const handleCopyResubmit = (pr: PurchaseRequestRecord) => {
    const copied = copyForResubmit(pr as any);
    setInitialData(copied);
    setModalOpen(true);
  };

  const handleSubmitPr = async (id: string) => {
    if (!(await confirm({ message: t("구매요청서를 결재 상신하시겠습니까?") }))) return;
    const targetPr = requisitions.find((r) => r.id === id);
    await submitRequisition(id, targetPr?.row_version ?? 1);
  };

  const handleCancelPr = async (id: string) => {
    if (!(await confirm({ message: t("구매요청서를 취소하시겠습니까?"), danger: true }))) return;
    await cancelRequisition(id);
  };

  const actor = {
    uid: appUser?.uid,
    role: appUser?.role,
    canManageWarehouse: hasPermission(appUser as any, "canManageWarehouse"),
  };

  return (
    <main className="w-full max-w-[95%] mx-auto p-4 md:p-8 flex flex-col min-h-screen">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold flex items-center gap-3">
            <FileText className="w-8 h-8 text-blue-600" />
            {t("구매요청서 관리")}
          </h1>
          <p className="text-neutral-500 text-sm mt-1">{t("물품 구매 및 견적 의뢰를 위한 구매요청서를 작성하고 결재를 진행합니다.")}</p>
        </div>
        <div className="flex items-center gap-2">
          <a href={`/${lang}/approval`} className="bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 font-bold px-4 py-3 rounded-2xl flex items-center gap-2 text-xs border border-neutral-200 dark:border-neutral-700">
            <ExternalLink className="w-4 h-4 text-amber-600" />
            {t("전자결재함 바로가기")}
          </a>
          <button type="button" onClick={handleOpenNew} className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-5 py-3 rounded-2xl flex items-center gap-2 text-xs shadow-lg shadow-blue-500/20">
            <Plus className="w-4 h-4" />
            {t("구매요청서 작성")}
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2 mb-6 overflow-x-auto pb-1">
        {["ALL", "DRAFT", "PENDING_APPROVAL", "APPROVED", "REJECTED", "CANCELED"].map((st) => (
          <button key={st} type="button" onClick={() => setStatusFilter(st)} className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${statusFilter === st ? "bg-blue-600 text-white shadow-md shadow-blue-500/20" : "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200"}`}>
            {st === "ALL" ? t("전체") : st === "DRAFT" ? t("임시저장") : st === "PENDING_APPROVAL" ? t("결재대기") : st === "APPROVED" ? t("승인완료") : st === "REJECTED" ? t("반려") : t("취소")}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 text-neutral-500">
          <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin mb-3"></div>
          <p className="text-sm font-semibold">{t("데이터를 불러오는 중입니다...")}</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-16 text-center text-neutral-500">
          <FileText className="w-12 h-12 mx-auto mb-3 text-neutral-300 dark:text-neutral-700" />
          <h4 className="font-bold text-base mb-1">{t("등록된 구매요청서가 없습니다.")}</h4>
          <p className="text-xs">{t("신규 구매요청서를 작성하여 결재를 요청해보세요.")}</p>
        </div>
      ) : (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-neutral-50 dark:bg-neutral-800/60 text-neutral-500 font-semibold border-b border-neutral-200 dark:border-neutral-800">
                <tr>
                  <th className="py-3.5 px-4">{t("문서번호")}</th>
                  <th className="py-3.5 px-4">{t("제목")}</th>
                  <th className="py-3.5 px-4">{t("품목수")}</th>
                  <th className="py-3.5 px-4">{t("필요일자")}</th>
                  <th className="py-3.5 px-4">{t("상태")}</th>
                  <th className="py-3.5 px-4 text-right">{t("관리")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {filtered.map((pr) => {
                  const statusKey = pr.effective_status || pr.status;
                  const badge = getRequisitionStatusBadge(statusKey);
                  const showSubmit = canSubmit(pr, actor);
                  const showCancel = canCancel(pr, actor);
                  const isRejected = (statusKey || "").toUpperCase() === "REJECTED";

                  return (
                    <tr key={pr.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/30">
                      <td className="py-3 px-4 font-mono font-bold text-neutral-700 dark:text-neutral-300">{pr.document_no || pr.pr_number || pr.id.slice(0, 8)}</td>
                      <td className="py-3 px-4 font-medium text-neutral-800 dark:text-neutral-200">{pr.title}</td>
                      <td className="py-3 px-4 text-neutral-600 dark:text-neutral-400">{(pr.items || []).length}{t("건")}</td>
                      <td className="py-3 px-4 text-neutral-600 dark:text-neutral-400">{pr.needed_by || pr.request_date || "-"}</td>
                      <td className="py-3 px-4">
                        <span className={`inline-block px-2.5 py-1 rounded-full text-xs font-semibold ${badge.colorClass}`}>
                          {statusKey === "DRAFT" ? t("임시저장") : statusKey === "APPROVED" ? t("승인완료") : statusKey === "REJECTED" ? t("반려") : statusKey === "RFQ_OPEN" ? t("견적요청중") : statusKey === "AWARDED" ? t("발주완료") : statusKey === "CANCELED" || statusKey === "CANCELLED" ? t("취소") : t("결재대기")}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                        {showSubmit && (
                          <button type="button" onClick={() => handleSubmitPr(pr.id)} className="px-2.5 py-1 bg-blue-600 text-white rounded-lg font-bold hover:bg-blue-700">
                            {t("상신")}
                          </button>
                        )}
                        {isRejected && (
                          <button type="button" onClick={() => handleCopyResubmit(pr)} className="px-2.5 py-1 bg-amber-500 text-white rounded-lg font-bold hover:bg-amber-600">
                            {t("복사 재작성")}
                          </button>
                        )}
                        {showCancel && (
                          <button type="button" onClick={() => handleCancelPr(pr.id)} className="px-2.5 py-1 bg-neutral-200 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-300 rounded-lg font-semibold hover:bg-neutral-300">
                            {t("취소")}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <RequisitionFormModal
        isOpen={modalOpen}
        initialData={initialData}
        onClose={() => setModalOpen(false)}
        onSubmit={createRequisition}
      />
    </main>
  );
}
