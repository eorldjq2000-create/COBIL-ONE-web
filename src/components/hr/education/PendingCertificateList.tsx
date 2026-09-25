"use client";

import React, { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { EducationRecord } from "@/hooks/useEducationCompliances";
import { FileCheck, Check, X, Clock, FileText } from "lucide-react";

interface PendingCertificateListProps {
  records: EducationRecord[];
  onReview: (payload: { recordId: string; decision: 'APPROVE' | 'REJECT'; reason?: string }) => Promise<any>;
}

export default function PendingCertificateList({ records, onReview }: PendingCertificateListProps) {
  const { appUser } = useAuth();
  const { t } = useLanguage();

  const isMaster = appUser?.role === "master";
  const isAdmin = appUser?.role === "admin";
  const permissionLevel = appUser?.permission_level || 10;
  const customPermissions = (appUser?.custom_permissions || {}) as Record<string, any>;
  const hasHrPermission =
    isMaster ||
    isAdmin ||
    permissionLevel >= 80 ||
    customPermissions.canViewHR === true ||
    customPermissions.canViewAllPayroll === true;

  const [activeRejectId, setActiveRejectId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState<string>("");
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  if (!hasHrPermission) {
    return null;
  }

  const pendingList = records.filter((r) => r.status === "PENDING_REVIEW");

  const handleApprove = async (recordId: string) => {
    setProcessingId(recordId);
    setActionError(null);
    try {
      await onReview({ recordId, decision: "APPROVE" });
    } catch (err: any) {
      setActionError(err.message || t("승인 처리 중 오류가 발생했습니다."));
    } finally {
      setProcessingId(null);
    }
  };

  const handleReject = async (recordId: string) => {
    if (!rejectReason.trim()) {
      setActionError(t("반려 사유를 입력해 주세요."));
      return;
    }
    setProcessingId(recordId);
    setActionError(null);
    try {
      await onReview({ recordId, decision: "REJECT", reason: rejectReason.trim() });
      setActiveRejectId(null);
      setRejectReason("");
    } catch (err: any) {
      setActionError(err.message || t("반려 처리 중 오류가 발생했습니다."));
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-200 dark:border-neutral-700 rounded-2xl p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-bold text-neutral-900 dark:text-white">
          <FileCheck className="w-4 h-4 text-amber-600" />
          <span>{t("인사 담당자 수료증 확인 대기열")}</span>
        </div>
        <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 font-bold">
          {pendingList.length}{t("건 대기")}
        </span>
      </div>

      {actionError && (
        <p className="text-xs text-rose-600 dark:text-rose-400 font-bold">{actionError}</p>
      )}

      {pendingList.length === 0 ? (
        <div className="py-6 text-center text-xs text-neutral-400 dark:text-neutral-500">
          <Clock className="w-6 h-6 mx-auto mb-1.5 opacity-40" />
          <p>{t("현재 확인 대기 중인 외부 교육 수료증이 없습니다.")}</p>
        </div>
      ) : (
        <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
          {pendingList.map((item) => {
            const courseTitle =
              item.ocr_parsed_data?.course_name ||
              (item.type === "OCR_CERTIFICATE" ? t("외부 수료증 검증 요청") : t("교육 수료증"));
            const studentInfo =
              item.ocr_parsed_data?.student_name ||
              item.employee_id ||
              t("사원");
            const isProcessing = processingId === item.id;
            const isRejecting = activeRejectId === item.id;

            return (
              <div
                key={item.id}
                className="p-3 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl space-y-2"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-blue-500 flex-shrink-0" />
                    <div>
                      <p className="text-xs font-bold text-neutral-900 dark:text-white">
                        {courseTitle}
                      </p>
                      <p className="text-[11px] text-neutral-500">
                        {t("이수자")}: {studentInfo} · {item.created_at?.slice(0, 10)}
                      </p>
                    </div>
                  </div>

                  {!isRejecting && (
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => handleApprove(item.id)}
                        disabled={isProcessing}
                        className="px-2.5 py-1 bg-emerald-600 text-white rounded-lg text-[11px] font-bold hover:bg-emerald-700 transition flex items-center gap-1 disabled:opacity-50"
                      >
                        <Check className="w-3 h-3" />
                        {t("승인")}
                      </button>
                      <button
                        onClick={() => {
                          setActiveRejectId(item.id);
                          setRejectReason("");
                          setActionError(null);
                        }}
                        disabled={isProcessing}
                        className="px-2.5 py-1 bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 rounded-lg text-[11px] font-bold hover:bg-rose-200 transition flex items-center gap-1 disabled:opacity-50"
                      >
                        <X className="w-3 h-3" />
                        {t("반려")}
                      </button>
                    </div>
                  )}
                </div>

                {isRejecting && (
                  <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 flex items-center gap-2">
                    <input
                      type="text"
                      placeholder={t("반려 사유를 입력하세요 (예: 직인 누락)")}
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      className="flex-1 text-xs p-1.5 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-950 text-neutral-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-rose-500"
                    />
                    <button
                      onClick={() => handleReject(item.id)}
                      disabled={isProcessing}
                      className="px-2.5 py-1.5 bg-rose-600 text-white rounded-lg text-[11px] font-bold hover:bg-rose-700 transition disabled:opacity-50"
                    >
                      {t("반려 확정")}
                    </button>
                    <button
                      onClick={() => {
                        setActiveRejectId(null);
                        setRejectReason("");
                      }}
                      className="px-2 py-1.5 bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 rounded-lg text-[11px] font-bold hover:bg-neutral-300 transition"
                    >
                      {t("취소")}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
