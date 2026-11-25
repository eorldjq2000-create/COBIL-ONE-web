"use client";

import { useState, useEffect } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { isLocalInstallMode } from "@/lib/local/localMode";
import { useLanguage } from "@/contexts/LanguageContext";
import { Clock, X } from "lucide-react";

export interface ScheduleItem {
  id?: string;
  starts_at: string;
  ends_at: string;
  message?: string;
  notice_hours_before?: number;
  status?: string;
}

interface MaintenanceNoticeBannerProps {
  previewSchedule?: ScheduleItem;
  className?: string;
}

export function formatKstDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString("ko-KR", { timeZone: "Asia/Seoul",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: false,
    });
  } catch {
    return iso;
  }
}

export function findNoticeSchedule(
  schedules: ScheduleItem[],
  isActive: boolean,
  nowMs: number = Date.now()
): ScheduleItem | null {
  if (isActive || !Array.isArray(schedules) || schedules.length === 0) {
    return null;
  }

  const upcoming = schedules.filter((s) => {
    if (s.status && s.status !== "SCHEDULED") return false;
    const startMs = new Date(s.starts_at).getTime();
    const endMs = new Date(s.ends_at).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) return false;

    const noticeHours = typeof s.notice_hours_before === "number" ? s.notice_hours_before : 24;
    const noticeStartMs = startMs - noticeHours * 3600 * 1000;
    return nowMs >= noticeStartMs && nowMs < startMs;
  });

  if (upcoming.length === 0) return null;

  upcoming.sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime());
  return upcoming[0];
}

export default function MaintenanceNoticeBanner({
  previewSchedule,
  className = "",
}: MaintenanceNoticeBannerProps) {
  const { t } = useLanguage();
  const [activeSchedule, setActiveSchedule] = useState<ScheduleItem | null>(
    previewSchedule || null
  );
  const [isDismissed, setIsDismissed] = useState(false);

  useEffect(() => {
    if (previewSchedule) {
      setActiveSchedule(previewSchedule);
      return;
    }

    if (isLocalInstallMode() || !db) {
      setActiveSchedule(null);
      return;
    }

    const unsub = onSnapshot(
      doc(db, "system_config", "maintenance"),
      (snap) => {
        if (!snap.exists()) {
          setActiveSchedule(null);
          return;
        }
        const data = snap.data();
        const sched = findNoticeSchedule(data?.schedules || [], data?.is_active || false);
        setActiveSchedule(sched);
      },
      () => {
        setActiveSchedule(null);
      }
    );

    return () => unsub();
  }, [previewSchedule]);

  if (isDismissed || !activeSchedule) return null;

  const startText = formatKstDateTime(activeSchedule.starts_at);
  const endText = formatKstDateTime(activeSchedule.ends_at);
  const timePeriod = `${startText} ~ ${endText}`;

  return (
    <div
      role="alert"
      className={`w-full bg-amber-500/15 border-b border-amber-500/30 text-amber-900 dark:text-amber-200 px-4 py-2 text-xs md:text-sm font-medium flex items-center justify-between gap-3 ${className}`}
    >
      <div className="flex items-center gap-2 flex-wrap">
        <span className="flex items-center gap-1 font-bold text-amber-700 dark:text-amber-300 bg-amber-100 dark:bg-amber-900/60 px-2 py-0.5 rounded">
          <Clock className="w-3.5 h-3.5" />
          {t("maintenance.pre_notice_badge")}
        </span>
        <span className="font-semibold">{t("maintenance.pre_notice_title")}</span>
        <span className="font-mono bg-white/70 dark:bg-black/30 px-1.5 py-0.5 rounded">
          {timePeriod}
        </span>
        {activeSchedule.message ? (
          <span className="text-amber-800 dark:text-amber-300/90">{activeSchedule.message}</span>
        ) : null}
      </div>

      <button
        onClick={() => setIsDismissed(true)}
        aria-label={t("maintenance.close")}
        className="text-amber-700 hover:text-amber-900 dark:text-amber-400 dark:hover:text-amber-200 p-1 rounded transition-colors"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
