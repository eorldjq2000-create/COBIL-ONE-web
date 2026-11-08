"use client"

import { useState, useEffect } from "react"
import { createPortal } from "react-dom"
import { Bell, X } from "lucide-react"
import { useLocalizedRouter } from "@/hooks/useLocalizedRouter"
import { useLanguage } from "@/contexts/LanguageContext";
import DiffViewerModal from "./finance/DiffViewerModal";
import { toast } from "sonner";
import AlarmItemList, { Alarm } from "./alarm-center/AlarmItemList";
import { useAlarmCenter } from "./alarm-center/useAlarmCenter";

export default function AlarmCenter() {
  const { t } = useLanguage();
  const router = useLocalizedRouter()
  const [isOpen, setIsOpen] = useState(false)
  const [selectedDlq, setSelectedDlq] = useState<any>(null)
  const [mounted, setMounted] = useState(false)

  const { alarms, dlqAlarms, hasPermission, readOne, readAll, dismiss } = useAlarmCenter();

  useEffect(() => {
    setMounted(true)
  }, [])

  const handleReadAlarm = async (alarm: Alarm) => {
    if (alarm.type === "DLQ_ALERT") {
      setSelectedDlq({ id: alarm.id, ...alarm.raw_dlq });
      return;
    }
    
    if (alarm.tx_id) {
      router.push(`/warehouse/transactions?highlight=${alarm.tx_id}&t=${Date.now()}`)
    } else {
      router.push(`/warehouse/transactions`)
    }
    
    setIsOpen(false)

    if (!alarm.is_read) {
      await readOne(alarm.id);
    }
  }

  const handleDismissAlarm = async (e: React.MouseEvent, alarm: Alarm) => {
    e.preventDefault()
    e.stopPropagation()

    if (alarm.type === "DLQ_ALERT") { setSelectedDlq({ id: alarm.id, ...alarm.raw_dlq }); return; }
    await dismiss(alarm.id);
  }

  const handleClearAll = async () => {
    if (alarms.length === 0) return;
    const ok = await readAll();
    if (ok) {
      toast.success(t("모든 알림을 확인 처리했습니다."));
    } else {
      toast.error(t("알림 확인 처리에 실패했습니다."));
    }
    setIsOpen(false);
  };

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement
      if (isOpen && !target.closest("#alarm-panel") && !target.closest("#alarm-trigger")) {
        setIsOpen(false)
      }
    }
    document.addEventListener("mousedown", handleClickOutside)
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [isOpen])

  if (!mounted || !hasPermission) return null

  const allAlarms = [...dlqAlarms, ...alarms].sort((a, b) => {
    const timeA = typeof a.created_at === 'string' ? Date.parse(a.created_at) : 0;
    const timeB = typeof b.created_at === 'string' ? Date.parse(b.created_at) : 0;
    return timeB - timeA;
  });

  const unreadCount = allAlarms.filter(a => !a.is_read).length

  return (
    <>
      <button 
        id="alarm-trigger"
        onClick={() => setIsOpen(!isOpen)}
        aria-label={t("알림 센터 열기")}
        className="relative p-2 text-neutral-500 hover:bg-neutral-200 dark:hover:bg-neutral-800 rounded-full transition-colors"
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-red-500 rounded-full animate-pulse" />
        )}
      </button>

      {mounted && createPortal(
        <>
          {isOpen && (
            <div 
              className="fixed inset-0 bg-black/20 backdrop-blur-sm z-[60] transition-opacity"
              onClick={() => setIsOpen(false)}
            />
          )}

          <div id="alarm-panel" className={`fixed top-0 right-0 h-screen w-80 max-w-[90vw] bg-white dark:bg-neutral-900 border-l border-neutral-200 dark:border-neutral-800 shadow-2xl z-[70] transform transition-transform duration-300 flex flex-col ${isOpen ? "translate-x-0" : "translate-x-full"}`}>
            <div className="flex items-center justify-between p-4 border-b border-neutral-100 dark:border-neutral-800">
              <div className="flex items-center gap-2">
                <Bell className="w-5 h-5 text-neutral-700 dark:text-neutral-300" />
                <h2 className="font-bold text-lg">{t('알람 센터')}</h2>
                {unreadCount > 0 && (
                  <span className="bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400 text-xs font-bold px-2 py-0.5 rounded-full">
                    {unreadCount}
                  </span>
                )}
              </div>
              <button onClick={() => setIsOpen(false)} aria-label={t("알림 센터 닫기")} className="p-1 text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-200 rounded-md">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar">
              <AlarmItemList
                alarms={allAlarms}
                onReadAlarm={handleReadAlarm}
                onDismissAlarm={handleDismissAlarm}
              />
              {dlqAlarms.length === 0 && (
                <p className="text-xs text-neutral-400">{t('DLQ 경보 내역은 준비 중입니다.')}</p>
              )}
            </div>

            {alarms.length > 0 && (
              <div className="p-4 border-t border-neutral-100 dark:border-neutral-800">
                <button 
                  onClick={handleClearAll}
                  className="w-full py-2 text-sm font-bold text-neutral-500 hover:text-neutral-900 dark:hover:text-white bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 rounded-lg transition-colors"
                >
                  {t('전체 읽음')}</button>
              </div>
            )}
          </div>
          
          {selectedDlq && (
            <DiffViewerModal 
              dlqItem={selectedDlq} 
              onClose={() => setSelectedDlq(null)} 
              onResolved={() => setSelectedDlq(null)} 
            />
          )}
        </>,
        document.body
      )}
    </>
  )
}
