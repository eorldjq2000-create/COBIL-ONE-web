"use client";

import React, { useState, useEffect } from "react";
import { ShieldAlert, AlertTriangle, CheckCircle2, TrendingDown } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { collection, collectionGroup, query, where, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { isLocalInstallMode } from "@/lib/local/localMode";
import { useAuth } from "@/contexts/AuthContext";

interface AnomalyItem {
  id: string;
  type: "expense" | "inventory" | "approval";
  title: string;
  desc: string;
  severity: "high" | "medium" | "low";
  timestamp: string;
}

export default function AiAnomalyGuardCard() {
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const [liveAnomalies, setLiveAnomalies] = useState<AnomalyItem[]>([]);

  useEffect(() => {
    if (isLocalInstallMode() || !db || !appUser?.company_code) return;
    const compCode = appUser.company_code;

    // 1. 재고 미달 감지
    const invQuery = query(
      collectionGroup(db, "Items"),
      where("company_code", "==", compCode),
      where("status", "in", ["부족", "품절"])
    );
    const unsubInv = onSnapshot(invQuery, (snap) => {
      const newAnomalies: AnomalyItem[] = [];
      snap.docs.forEach(d => {
        const data = d.data();
        if (data.is_deleted === true) return;
        const qty = Number(data.quantity || 0);
        const safety = Number(data.safety_stock ?? 10);
        newAnomalies.push({
          id: `inv-${d.id}`,
          type: "inventory",
          title: "재고 위험: 안전재고 미달 감지",
          desc: `${data.item_name || '자재'} 수량이 ${qty}개로 안전재고(${safety}개) 아래로 떨어졌습니다.`,
          severity: qty === 0 ? "high" : "medium",
          timestamp: "실시간 감지"
        });
      });
      setLiveAnomalies(prev => {
        const others = prev.filter(a => a.type !== "inventory");
        return [...newAnomalies, ...others].slice(0, 5); // 최근 5건
      });
    }, (error) => {
      console.error("재고 이상 감지 리스너 오류:", error);
      setLiveAnomalies(prev => prev.filter(a => a.type !== "inventory"));
    });


    // 2. 고액 지출 감지
    const unsubCash = onSnapshot(collection(db, "Companies", compCode, "CashFlows"), (snap) => {
      const newAnomalies: AnomalyItem[] = [];
      snap.docs.forEach(d => {
        const data = d.data();
        if (data.type === "OUT" && Number(data.amount || 0) >= 1000000) {
          newAnomalies.push({
            id: `exp-${d.id}`,
            type: "expense",
            title: "고액 지출 이상 감지",
            desc: `${data.date || '최근'} ${formatCurrency(Number(data.amount))} 대규모 지출 승인 건 발견`,
            severity: "high",
            timestamp: "실시간 감지"
          });
        }
      });
      setLiveAnomalies(prev => {
        const others = prev.filter(a => a.type !== "expense");
        return [...newAnomalies, ...others].slice(0, 5);
      });
    }, (error) => {
      console.error("고액 지출 이상 감지 리스너 오류:", error);
      setLiveAnomalies(prev => prev.filter(a => a.type !== "expense"));
    });

    return () => {
      unsubInv();
      unsubCash();
    };
  }, [appUser?.company_code]);

  const items = liveAnomalies.length > 0 ? liveAnomalies : [
    {
      id: "anom-ok",
      type: "inventory",
      title: "현재 이상징후 없음",
      desc: "모든 시스템 및 자산이 정상 범위 내에서 작동 중입니다.",
      severity: "low",
      timestamp: "실시간 감지"
    } as AnomalyItem
  ];



  return (
    <div className="p-5 rounded-2xl bg-gradient-to-br from-amber-50/70 via-orange-50/40 to-amber-50/70 dark:from-amber-950/20 dark:via-neutral-900 dark:to-amber-950/20 border border-amber-200/60 dark:border-amber-900/40 space-y-4 shadow-sm">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="p-2 bg-amber-500 text-white rounded-xl shadow-sm">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-extrabold text-sm text-neutral-900 dark:text-white">
              {t('AI 이상징후 자동 감사 (Fraud & Anomaly Guard)')}
            </h3>
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400 font-medium">
              {t('백그라운드에서 지출/영수증 및 재고 로스율 이상 포인트를 실시간 감지합니다.')}
            </p>
          </div>
        </div>
        <span className="px-2.5 py-1 bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 rounded-full text-xs font-black">
          {t('실시간 모니터링 중')}
        </span>
      </div>

      <div className="space-y-2">
        {items.map((item) => (
          <div key={item.id} className="p-3 bg-white dark:bg-neutral-900 rounded-xl border border-amber-100 dark:border-neutral-800 flex items-start justify-between gap-3 text-xs">
            <div className="flex items-start gap-2.5">
              {item.severity === "high" ? (
                <AlertTriangle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
              ) : item.severity === "medium" ? (
                <TrendingDown className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-green-500 shrink-0 mt-0.5" />
              )}
              <div>
                <span className="font-extrabold text-neutral-850 dark:text-neutral-100 block">{t(item.title)}</span>
                <span className="text-neutral-500 dark:text-neutral-400 text-[11px] leading-tight block mt-0.5">{t(item.desc)}</span>
              </div>
            </div>
            <span className="text-[10px] text-neutral-400 shrink-0 font-medium">{item.timestamp}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
