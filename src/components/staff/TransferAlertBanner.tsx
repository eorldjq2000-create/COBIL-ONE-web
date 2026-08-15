"use client";

import React from "react";
import { UserCog } from "lucide-react";
import { BranchTransfer } from "@/hooks/staff-management/types";
import { useLanguage } from "@/contexts/LanguageContext";

interface TransferAlertBannerProps {
  transfers: BranchTransfer[];
  isDirectorOrAbove: boolean;
  userBranch?: string;
  onAcceptTransfer: (tr: BranchTransfer) => void;
  onRejectTransfer: (tr: BranchTransfer) => void;
}

export function TransferAlertBanner({
  transfers,
  isDirectorOrAbove,
  userBranch,
  onAcceptTransfer,
  onRejectTransfer,
}: TransferAlertBannerProps) {
  const { t } = useLanguage();

  const pendingTransfers = transfers.filter(
    (tr) =>
      tr.status === "PENDING" &&
      (isDirectorOrAbove || tr.to_branch === userBranch || tr.from_branch === userBranch)
  );

  if (pendingTransfers.length === 0) return null;

  return (
    <div className="p-4 border border-blue-200 dark:border-blue-900/50 bg-blue-50/50 dark:bg-blue-900/10 rounded-xl space-y-3">
      <h3 className="text-sm font-extrabold text-blue-900 dark:text-blue-300 flex items-center gap-2">
        <UserCog className="w-4 h-4" /> {t("지점 발령 요청 대기함")}
      </h3>
      <div className="space-y-2">
        {pendingTransfers.map((tr) => {
          const isReceived = isDirectorOrAbove || tr.to_branch === userBranch;
          return (
            <div
              key={tr.id}
              className="flex items-center justify-between p-3 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg"
            >
              <div className="flex flex-col">
                <span className="text-sm font-bold dark:text-white">
                  {tr.staff_name}{" "}
                  <span className="text-neutral-500 text-xs font-normal">
                    ({tr.from_branch} → {tr.to_branch})
                  </span>
                </span>
                <span className="text-[10px] text-gray-400">
                  {t("요청자:")} {tr.requested_by_name}
                </span>
              </div>
              {isReceived ? (
                <div className="flex gap-1.5">
                  <button
                    onClick={() => onAcceptTransfer(tr)}
                    className="px-3 py-1 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-md"
                  >
                    {t("승인")}
                  </button>
                  <button
                    onClick={() => onRejectTransfer(tr)}
                    className="px-3 py-1 text-xs font-bold text-red-600 bg-red-50 hover:bg-red-100 dark:bg-red-950/30 dark:hover:bg-red-950/50 rounded-md"
                  >
                    {t("반려")}
                  </button>
                </div>
              ) : (
                <span className="text-xs font-medium text-amber-600 bg-amber-50 dark:bg-amber-950/30 dark:text-amber-400 px-2 py-1 rounded">
                  {t("수락 대기중")}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
