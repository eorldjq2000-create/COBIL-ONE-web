import React from "react";
import { AlertCircle, PackageX, CalendarX, X, CheckCircle2 } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { formatKstDateTime } from "@/lib/kst";

export interface Alarm {
  id: string;
  type: string;
  message: string;
  tx_id?: string;
  item_id: string;
  is_read: boolean;
  created_at: any;
  raw_dlq?: any;
}

interface AlarmItemListProps {
  alarms: Alarm[];
  onReadAlarm: (alarm: Alarm) => void;
  onDismissAlarm: (e: React.MouseEvent, alarm: Alarm) => void;
}

export default function AlarmItemList({
  alarms,
  onReadAlarm,
  onDismissAlarm,
}: AlarmItemListProps) {
  const { t } = useLanguage();

  if (alarms.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-neutral-400 space-y-3">
        <CheckCircle2 className="w-12 h-12 text-green-200 dark:text-green-900/50" />
        <p className="font-medium text-sm">{t("새로운 알람이 없습니다.")}</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {alarms.map((alarm) => (
        <div
          key={alarm.id}
          onClick={() => onReadAlarm(alarm)}
          className={`group cursor-pointer p-3 border rounded-xl transition-colors flex gap-3 items-center ${
            alarm.is_read
              ? "bg-transparent border-transparent opacity-60 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              : "bg-neutral-50 hover:bg-blue-50 dark:bg-neutral-950 dark:hover:bg-blue-900/20 border-neutral-200 dark:border-neutral-800 shadow-sm"
          }`}
        >
          <div className="shrink-0">
            {alarm.type === "ABNORMAL_QTY" && (
              <AlertCircle className={`w-5 h-5 ${alarm.is_read ? "text-neutral-400" : "text-orange-500"}`} />
            )}
            {alarm.type === "LOW_STOCK" && (
              <PackageX className={`w-5 h-5 ${alarm.is_read ? "text-neutral-400" : "text-yellow-500"}`} />
            )}
            {alarm.type === "EXPIRED" && (
              <CalendarX className={`w-5 h-5 ${alarm.is_read ? "text-neutral-400" : "text-red-500"}`} />
            )}
            {alarm.type === "DLQ_ALERT" && (
              <AlertCircle className="w-5 h-5 text-red-600 animate-pulse" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <p
              className={`text-sm leading-tight ${
                alarm.is_read
                  ? "font-normal text-neutral-600 dark:text-neutral-400"
                  : "font-medium text-neutral-900 dark:text-neutral-100"
              }`}
            >
              {alarm.message}
            </p>
            <p className="text-xs text-neutral-400 mt-1">
              {formatKstDateTime(alarm.created_at, 'locale') || "방금 전"}
            </p>
          </div>
          <button
            onClick={(e) => onDismissAlarm(e, alarm)}
            className="shrink-0 p-2 text-neutral-300 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-md transition-colors"
            title={t("알람 지우기")}
            aria-label={t("알람 지우기")}
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      ))}
    </div>
  );
}
