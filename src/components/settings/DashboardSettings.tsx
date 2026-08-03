"use client";

import React, { useState, useEffect } from "react";
import { doc, getDoc } from "firebase/firestore";
import { db, auth } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";

export default function DashboardSettings() {
  const { appUser } = useAuth();
  const { t } = useLanguage();
  const [isLoading, setIsLoading] = useState(false);
  const [visibleWidgets, setVisibleWidgets] = useState({
    finance: true,
    sales: true,
    warehouse: true,
    mes: true,
    approval: true,
  });

  useEffect(() => {
    const fetchSettings = async () => {
      if (!appUser?.uid) return;
      const userRef = doc(db, "Users", appUser.uid);
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        const data = snap.data();
        if (data.dashboard_widgets) {
          setVisibleWidgets(prev => ({ ...prev, ...data.dashboard_widgets }));
        }
      }
    };
    fetchSettings();
  }, [appUser?.uid]);

  const handleToggle = async (key: keyof typeof visibleWidgets) => {
    if (!appUser?.uid) return;
    
    const newValue = !visibleWidgets[key];
    const newSettings = { ...visibleWidgets, [key]: newValue };
    setVisibleWidgets(newSettings);
    
    setIsLoading(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch("/api/settings/dashboard", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({ dashboard_widgets: newSettings })
      });
      if (!res.ok) throw new Error("API 요청 실패");
      toast.success(t("설정이 저장되었습니다."));
    } catch (error) {
      console.error(error);
      toast.error(t("설정 저장에 실패했습니다."));
      // Revert on error
      setVisibleWidgets(visibleWidgets);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="bg-white/60 dark:bg-[#1a1a1a]/60 backdrop-blur-xl border border-black/5 dark:border-white/5 rounded-2xl p-6">
      <div className="flex items-center gap-3 mb-6">
        <div className="w-10 h-10 rounded-xl bg-blue-500/10 flex items-center justify-center">
          <svg className="w-5 h-5 text-blue-600 dark:text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
          </svg>
        </div>
        <div>
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
            {t("대시보드 위젯 설정")}
          </h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {t("경영자 리포트에 표시할 위젯을 선택하세요")}
          </p>
        </div>
      </div>

      <div className="space-y-4">
        {[
          { id: "finance", label: t("스마트 회계 & 자금") },
          { id: "sales", label: t("스마트 영업 & 구매") },
          { id: "warehouse", label: t("스마트 창고 & 재고") },
          { id: "mes", label: t("MES 생산 & BOM") },
          { id: "approval", label: t("스마트 결재 라인") }
        ].map((item) => (
          <div key={item.id} className="flex items-center justify-between p-4 rounded-xl bg-gray-50/50 dark:bg-white/5 border border-black/5 dark:border-white/5">
            <span className="text-sm font-medium text-gray-900 dark:text-white">{item.label}</span>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                className="sr-only peer"
                checked={visibleWidgets[item.id as keyof typeof visibleWidgets]}
                onChange={() => handleToggle(item.id as keyof typeof visibleWidgets)}
                disabled={isLoading}
              />
              <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-blue-600"></div>
            </label>
          </div>
        ))}
      </div>
    </div>
  );
}
