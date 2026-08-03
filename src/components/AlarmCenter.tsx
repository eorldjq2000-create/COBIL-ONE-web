"use client"

import { useState, useEffect } from "react"
import { createPortal } from "react-dom"
import { collection, query, where, onSnapshot, orderBy, doc, writeBatch, limit } from "firebase/firestore"
import { db, auth } from "@/lib/firebase"
import { useAuth } from "@/contexts/AuthContext"
import { Bell, X, AlertCircle, PackageX, CalendarX, CheckCircle2, ChevronRight } from "lucide-react"
import { useRouter } from "next/navigation"
import { useLanguage } from "@/contexts/LanguageContext";
import DiffViewerModal from "./finance/DiffViewerModal";
import { toast } from "sonner";

interface Alarm {
  id: string
  type: string
  message: string
  tx_id?: string
  item_id: string
  is_read: boolean
  created_at: any
}

export default function AlarmCenter() {
    const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth()
  const router = useRouter()
  const [isOpen, setIsOpen] = useState(false)
  const [alarms, setAlarms] = useState<Alarm[]>([])
  const [dlqAlarms, setDlqAlarms] = useState<Alarm[]>([]) // DLQ state
  const [selectedDlq, setSelectedDlq] = useState<any>(null) // To open DiffViewer
  const [mounted, setMounted] = useState(false)

  // 권한 체크: 대표, 이사, 부장만 접근 가능 (master 포함)
  const hasPermission = appUser?.role === "master" || 
    (appUser?.rank && ["부장", "이사", "대표"].includes(appUser.rank));

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    if (!db || !appUser?.company_code || !hasPermission) return
    const companyCode = appUser.company_code

    const alarmsRef = collection(db, "Companies", companyCode, "Inventory_Transactions")
    const q = query(
      alarmsRef,
      where("is_alarm", "==", true)
    )

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(d => {
        const tx = d.data()
        return { 
          id: d.id, 
          type: tx.alarm_type || "ABNORMAL_QTY",
          message: tx.alarm_message || `이상 수량 감지`,
          tx_id: d.id,
          item_id: tx.item_id,
          is_read: tx.is_read,
          created_at: tx.created_at
        } as Alarm
      })
      // 클라이언트 측 정렬 (복합 인덱스 에러 방지)
      data.sort((a, b) => {
        const timeA = a.created_at?.toMillis?.() || 0
        const timeB = b.created_at?.toMillis?.() || 0
        return timeB - timeA
      })
      setAlarms(data)
    }, (error) => {
      console.error("Failed to fetch alarms:", error)
    })

    // DLQ Query
    const dlqRef = collection(db, "Companies", companyCode, "System_DLQ")
    const dlqQ = query(dlqRef, where("resolved", "==", false))
    const unsubscribeDlq = onSnapshot(dlqQ, (snapshot) => {
      const data = snapshot.docs.map(d => {
        const docData = d.data();
        return {
          id: d.id,
          type: "DLQ_ALERT",
          message: `동기화 실패: ${docData.error_reason}`,
          item_id: docData.original_action?.id,
          is_read: false,
          created_at: docData.created_at,
          raw_dlq: docData // Store raw data for the modal
        } as Alarm & { raw_dlq: any }
      });
      setDlqAlarms(data);
    }, (err) => console.error(err));

    return () => {
      unsubscribe();
      unsubscribeDlq();
    }
  }, [appUser?.company_code])

  const handleReadAlarm = async (alarm: Alarm & { raw_dlq?: any }) => {
    const companyCode = appUser?.company_code
    if (!companyCode) return

    if (alarm.type === "DLQ_ALERT") {
      // Open Diff Viewer Modal
      setSelectedDlq({ id: alarm.id, ...alarm.raw_dlq });
      return;
    }
    
    // Navigate first
    if (alarm.tx_id) {
      router.push(`/warehouse/transactions?highlight=${alarm.tx_id}&t=${Date.now()}`)
    } else {
      router.push(`/warehouse/transactions`)
    }
    
    setIsOpen(false)

    if (!alarm.is_read) {
      try {
        const token = await auth.currentUser?.getIdToken();
        await fetch("/api/inventory/alarms", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
          body: JSON.stringify({ action: "read", alarmId: alarm.id })
        });
      } catch (e) {
        console.error("Failed to mark alarm as read", e)
      }
    }
  }

  const handleDismissAlarm = async (e: React.MouseEvent, alarm: Alarm) => {
    e.preventDefault()
    e.stopPropagation()
    const companyCode = appUser?.company_code
    if (!companyCode) return

    try {
      const token = await auth.currentUser?.getIdToken();
      await fetch("/api/inventory/alarms", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({ action: "dismiss", alarmId: alarm.id })
      });
    } catch (e) {
      console.error("Failed to dismiss alarm", e)
    }
  }

  const handleClearAll = async () => {
    const companyCode = appUser?.company_code
    if (!companyCode || alarms.length === 0) return
    
    try {
      const unreadIds = alarms.map(a => a.id);
      const token = await auth.currentUser?.getIdToken();
      await fetch("/api/inventory/alarms", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({ action: "clearAll", alarms: unreadIds })
      });
      toast.success(t("모든 알림을 확인 처리했습니다."))
      setIsOpen(false)
    } catch (e) {
      console.error("Failed to clear alarms", e)
    }
  }

  // Handle clicking outside to close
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
    const timeA = a.created_at?.toMillis?.() || 0;
    const timeB = b.created_at?.toMillis?.() || 0;
    return timeB - timeA;
  });

  const unreadCount = allAlarms.filter(a => !a.is_read).length

  return (
    <>
      <button 
        id="alarm-trigger"
        onClick={() => setIsOpen(!isOpen)}
        className="relative p-2 text-neutral-500 hover:bg-neutral-200 dark:hover:bg-neutral-800 rounded-full transition-colors"
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-red-500 rounded-full animate-pulse" />
        )}
      </button>

      {mounted && createPortal(
        <>
          {/* Slide-over Overlay */}
          {isOpen && (
            <div 
              className="fixed inset-0 bg-black/20 backdrop-blur-sm z-[60] transition-opacity"
              onClick={() => setIsOpen(false)}
            />
          )}

          {/* Slide-over Panel */}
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
              <button onClick={() => setIsOpen(false)} className="p-1 text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-200 rounded-md">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar">
              {allAlarms.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-neutral-400 space-y-3">
                  <CheckCircle2 className="w-12 h-12 text-green-200 dark:text-green-900/50" />
                  <p className="font-medium text-sm">{t('새로운 알람이 없습니다.')}</p>
                </div>
              ) : (
                allAlarms.map(alarm => (
                  <div 
                    key={alarm.id}
                    onClick={() => handleReadAlarm(alarm)}
                    className={`group cursor-pointer p-3 border rounded-xl transition-colors flex gap-3 items-center ${
                      alarm.is_read 
                        ? "bg-transparent border-transparent opacity-60 hover:bg-neutral-100 dark:hover:bg-neutral-800" 
                        : "bg-neutral-50 hover:bg-blue-50 dark:bg-neutral-950 dark:hover:bg-blue-900/20 border-neutral-200 dark:border-neutral-800 shadow-sm"
                    }`}
                  >
                    <div className="shrink-0">
                      {alarm.type === "ABNORMAL_QTY" && <AlertCircle className={`w-5 h-5 ${alarm.is_read ? 'text-neutral-400' : 'text-orange-500'}`} />}
                      {alarm.type === "LOW_STOCK" && <PackageX className={`w-5 h-5 ${alarm.is_read ? 'text-neutral-400' : 'text-yellow-500'}`} />}
                      {alarm.type === "EXPIRED" && <CalendarX className={`w-5 h-5 ${alarm.is_read ? 'text-neutral-400' : 'text-red-500'}`} />}
                      {alarm.type === "DLQ_ALERT" && <AlertCircle className={`w-5 h-5 text-red-600 animate-pulse`} />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className={`text-sm leading-tight ${alarm.is_read ? 'font-normal text-neutral-600 dark:text-neutral-400' : 'font-medium text-neutral-900 dark:text-neutral-100'}`}>
                        {alarm.message}
                      </p>
                      <p className="text-xs text-neutral-400 mt-1">
                        {alarm.created_at?.toDate ? alarm.created_at.toDate().toLocaleString() : "방금 전"}
                      </p>
                    </div>
                    <button 
                      onClick={(e) => handleDismissAlarm(e, alarm)}
                      className="shrink-0 p-2 text-neutral-300 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-md transition-colors"
                      title={t('알람 지우기')}
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                ))
              )}
            </div>

            {alarms.length > 0 && (
              <div className="p-4 border-t border-neutral-100 dark:border-neutral-800">
                <button 
                  onClick={handleClearAll}
                  className="w-full py-2 text-sm font-bold text-neutral-500 hover:text-neutral-900 dark:hover:text-white bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 rounded-lg transition-colors"
                >
                  {t('모두 지우기')}</button>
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
