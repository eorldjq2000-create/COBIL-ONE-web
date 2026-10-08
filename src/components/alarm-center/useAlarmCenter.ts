import { useEffect, useState } from "react";
import { collection, query, where, onSnapshot, orderBy, limit } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { Alarm } from "../alarm-center/AlarmItemList";
import { subscribeScoped } from "@/lib/branch/clientScope";

export function useAlarmCenter() {
  const { appUser } = useAuth();
  const [alarms, setAlarms] = useState<Alarm[]>([]);
  const [dlqAlarms, setDlqAlarms] = useState<Alarm[]>([]);

  const hasPermission =
    appUser?.role === "master" ||
    (appUser?.rank && ["부장", "이사", "대표"].includes(appUser.rank));

  useEffect(() => {
    if (!db || !appUser?.company_code || !hasPermission) return;
    const company_code = appUser.company_code;

    const alarmsRef = collection(db, "Companies", company_code, "Inventory_Transactions");
    const q = query(
      alarmsRef,
      where("is_alarm", "==", true),
      orderBy("created_at", "desc"),
      limit(50)
    );

    const unsubscribe = subscribeScoped(
      q,
      (snapshot) => {
        const data = snapshot.docs.map((d) => {
          const tx = d.data();
          return {
            id: d.id,
            type: tx.alarm_type || "ABNORMAL_QTY",
            message: tx.alarm_message || "이상 수량 감지",
            tx_id: d.id,
            item_id: tx.item_id,
            is_read: tx.is_read,
            created_at: tx.created_at,
          } as Alarm;
        });
        data.sort((a, b) => {
          const timeA = a.created_at?.toMillis?.() || 0;
          const timeB = b.created_at?.toMillis?.() || 0;
          return timeB - timeA;
        });
        setAlarms(data);
      },
      (error) => {
        console.error("Failed to fetch alarms:", error);
      },
      { orderBy: "created_at", direction: "desc", limit: 50 }
    );

    return () => unsubscribe();
  }, [appUser?.company_code, hasPermission]);

  const canSeeDlq = appUser?.role === "master" || appUser?.rank === "대표";

  useEffect(() => {
    if (!db || !appUser?.company_code || !canSeeDlq) return;
    const dlqQ = query(
      collection(db, "System_DLQ"),
      where("company_code", "==", appUser.company_code),
      where("resolved", "==", false),
      orderBy("created_at", "desc"),
      limit(50)
    );
    const unsubscribeDlq = onSnapshot(
      dlqQ,
      (snapshot) => {
        const data = snapshot.docs.map((d) => {
          const docData = d.data();
          return {
            id: d.id,
            type: "DLQ_ALERT",
            message: `동기화 실패: ${docData.error_reason}`,
            is_read: false,
            created_at: docData.created_at,
            raw_dlq: docData,
          } as Alarm;
        });
        setDlqAlarms(data);
      },
      (err) => console.error(err)
    );
    return () => unsubscribeDlq();
  }, [appUser?.company_code, canSeeDlq]);

  return { alarms, setAlarms, dlqAlarms, hasPermission };
}
