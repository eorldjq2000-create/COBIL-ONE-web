import React from "react";
import { FastForward, Users } from "lucide-react";
import { isParallelStep, stepProgress } from "@/lib/approval/lineHelpers";

interface ApprovalLineBadgesProps {
  line: unknown[];
  currentIndex: number;
  fallbackName?: string;
}

export default function ApprovalLineBadges({
  line,
  currentIndex,
  fallbackName,
}: ApprovalLineBadgesProps) {
  if (!line || line.length === 0) {
    return fallbackName ? (
      <span className="text-xs text-gray-500">{fallbackName}</span>
    ) : (
      <span className="text-gray-400">-</span>
    );
  }

  return (
    <div className="flex items-center justify-center gap-1">
      {line.map((rawStep, idx) => {
        const step = rawStep as Record<string, unknown>;
        let badgeColor =
          "bg-gray-100 text-gray-500 border-gray-200 dark:bg-neutral-800 dark:text-gray-400 dark:border-neutral-700";
        let icon: React.ReactNode = null;
        let label = String(step.rank || "결재");
        let tooltip = String(step.actual_approver_name || step.name || "");

        if (isParallelStep(rawStep)) {
          const progress = stepProgress(rawStep);
          icon = <Users className="w-3 h-3 inline mr-0.5" />;
          label = `합의 ${progress.approved}/${progress.total}`;
          const approverDetails = rawStep.approvers
            .map((a) => `${a.name || a.uid}(${a.status || "PENDING"})`)
            .join(", ");
          tooltip = `[${rawStep.mode || "ALL"}] ${approverDetails}`;

          if (step.status === "APPROVED" || progress.isComplete) {
            badgeColor =
              "bg-green-100 text-green-700 border-green-200 dark:bg-green-900/30 dark:text-green-400 dark:border-green-800/50";
          } else if (step.status === "REJECTED") {
            badgeColor =
              "bg-red-100 text-red-700 border-red-200 dark:bg-red-900/30 dark:text-red-400 dark:border-red-800/50";
          } else if (idx === currentIndex) {
            badgeColor =
              "bg-yellow-100 text-yellow-700 border-yellow-300 dark:bg-yellow-900/40 dark:text-yellow-400 dark:border-yellow-700/50 ring-2 ring-yellow-400/50";
          }
        } else {
          if (step.status === "APPROVED") {
            badgeColor =
              "bg-green-100 text-green-700 border-green-200 dark:bg-green-900/30 dark:text-green-400 dark:border-green-800/50";
          } else if (step.status === "SKIPPED") {
            badgeColor =
              "bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-400 dark:border-blue-800/50";
            icon = <FastForward className="w-3 h-3 inline mr-0.5" />;
          } else if (step.status === "REJECTED") {
            badgeColor =
              "bg-red-100 text-red-700 border-red-200 dark:bg-red-900/30 dark:text-red-400 dark:border-red-800/50";
          } else if (step.is_auto_approved) {
            badgeColor =
              "bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-400 dark:border-blue-800/50";
            icon = <FastForward className="w-3 h-3 inline mr-0.5" />;
          } else if (idx === currentIndex) {
            badgeColor =
              "bg-yellow-100 text-yellow-700 border-yellow-300 dark:bg-yellow-900/40 dark:text-yellow-400 dark:border-yellow-700/50 ring-2 ring-yellow-400/50";
          }
        }

        return (
          <div
            key={idx}
            className={`flex items-center px-1.5 py-0.5 border rounded text-[10px] font-bold ${badgeColor}`}
            title={tooltip}
          >
            {icon}
            {label}
          </div>
        );
      })}
    </div>
  );
}
