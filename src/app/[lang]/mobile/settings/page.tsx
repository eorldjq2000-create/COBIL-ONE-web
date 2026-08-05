"use client";

import React, { useState } from "react";
import { useRouter, useParams } from "next/navigation";
import { ChevronLeft, User, ShieldCheck, Globe, Moon, Sun, Hand, Bell, HardDrive, Info, Check, RefreshCw, Trash2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAppPreferences } from "@/hooks/settings/useAppPreferences";
import MobileHeaderLogo from "@/components/mobile/MobileHeaderLogo";
import { toast } from "sonner";

export default function MobileSettingsPage() {
  const router = useRouter();
  const params = useParams();
  const lang = (params?.lang as string) || "ko";
  const { appUser } = useAuth();
  const { setLang } = useLanguage();
  const { theme, setTheme, swipeSensitivity, handleSaveSwipeSensitivity } = useAppPreferences();

  const [pushEnabled, setPushEnabled] = useState(true);
  const [approvalAlert, setApprovalAlert] = useState(true);
  const [stockAlert, setStockAlert] = useState(true);
  const [cacheSize, setCacheSize] = useState("0.5 MB");
  const [isSyncing, setIsSyncing] = useState(false);

  const handleLangChange = (newLang: any) => {
    setLang(newLang);
    const currentPath = window.location.pathname;
    const newPath = currentPath.replace(/^\/(ko|en|ja|jp|zh)/i, `/${newLang.toLowerCase()}`);
    if (newPath !== currentPath) router.push(newPath);
  };

  const handleClearCache = () => {
    setCacheSize("0 MB");
    toast.success("모바일 캐시 데이터가 정리되었습니다.");
  };

  const handleOfflineSync = () => {
    setIsSyncing(true);
    setTimeout(() => {
      setIsSyncing(false);
      toast.success("오프라인 샌드박스 데이터 수동 동기화가 완료되었습니다.");
    }, 1000);
  };

  return (
    <div className="min-h-screen bg-[#F8F9FB] dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100 font-jakarta pb-20">
      <header className="sticky top-0 z-40 bg-[#F8F9FB]/90 dark:bg-neutral-950/90 backdrop-blur-xl px-4 py-3 flex items-center justify-between border-b border-neutral-200/60 dark:border-neutral-800">
        <div className="flex items-center gap-2">
          <button onClick={() => router.back()} className="p-1.5 -ml-1 rounded-full hover:bg-neutral-200/60 dark:hover:bg-neutral-800 transition-colors">
            <ChevronLeft className="w-5 h-5 text-neutral-700 dark:text-neutral-300" />
          </button>
          <MobileHeaderLogo />
        </div>
        <h1 className="text-base font-bold text-neutral-800 dark:text-neutral-200">설정</h1>
      </header>

      <main className="p-4 space-y-4 max-w-lg mx-auto">
        <section className="p-4 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 shadow-xs flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-indigo-50 dark:bg-indigo-950/50 flex items-center justify-center text-indigo-600 dark:text-indigo-400 font-bold border border-indigo-100 dark:border-indigo-900">
              <User className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm">{appUser?.user_name || "사원"}</span>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 font-semibold">{appUser?.rank || "담당자"}</span>
              </div>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">{appUser?.company_name || "코빌원"} · {appUser?.email}</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-extrabold px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
            <ShieldCheck className="w-3.5 h-3.5" /> Level {appUser?.permission_level || "99"}
          </span>
        </section>

        <section className="p-4 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 shadow-xs space-y-3">
          <h2 className="text-xs font-bold text-neutral-400 dark:text-neutral-500 tracking-wider flex items-center gap-1.5"><Globe className="w-3.5 h-3.5" /> 일반 & 화면 설정</h2>
          <div className="flex items-center justify-between text-xs pt-1">
            <span className="font-medium">다국어 선택</span>
            <div className="flex gap-1 bg-neutral-100 dark:bg-neutral-800 p-1 rounded-lg">
              {[["KO", "한국어"], ["EN", "EN"], ["JP", "JP"], ["ZH", "ZH"]].map(([code, label]) => (
                <button key={code} onClick={() => handleLangChange(code)} className={`px-2 py-1 rounded-md font-bold transition-all ${lang.toUpperCase() === code ? "bg-white dark:bg-neutral-700 shadow-xs text-indigo-600 dark:text-indigo-400" : "text-neutral-500"}`}>{label}</button>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between text-xs pt-2 border-t border-neutral-100 dark:border-neutral-800">
            <span className="font-medium">화면 테마 토글</span>
            <button onClick={() => setTheme(theme === "dark" ? "light" : "dark")} className="p-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5 font-bold">
              {theme === "dark" ? <Moon className="w-4 h-4 text-amber-400" /> : <Sun className="w-4 h-4 text-amber-500" />} {theme === "dark" ? "다크 모드" : "라이트 모드"}
            </button>
          </div>
        </section>

        <section className="p-4 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 shadow-xs space-y-3">
          <h2 className="text-xs font-bold text-neutral-400 dark:text-neutral-500 tracking-wider flex items-center gap-1.5"><Hand className="w-3.5 h-3.5" /> 스와이프 제스처 민감도 (Gesture)</h2>
          <div className="grid grid-cols-2 gap-2 pt-1">
            {[["높음 (30px)", "30"], ["보통 (50px)", "medium"], ["낮음 (80px)", "80"], ["끄기 (OFF)", "off"]].map(([label, val]) => (
              <button key={val} onClick={() => handleSaveSwipeSensitivity(val)} className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-between transition-all ${swipeSensitivity === val ? "border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400" : "border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800"}`}>
                <span>{label}</span>
                {swipeSensitivity === val && <Check className="w-3.5 h-3.5" />}
              </button>
            ))}
          </div>
        </section>

        <section className="p-4 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 shadow-xs space-y-3">
          <h2 className="text-xs font-bold text-neutral-400 dark:text-neutral-500 tracking-wider flex items-center gap-1.5"><Bell className="w-3.5 h-3.5" /> 알림 수신 설정</h2>
          {[["푸시 알림 전체 온/오프", pushEnabled, setPushEnabled], ["전자결재 승인 알림", approvalAlert, setApprovalAlert], ["재고 부족 경보 알림", stockAlert, setStockAlert]].map(([label, val, setVal], i) => (
            <div key={i} className={`flex items-center justify-between text-xs ${i > 0 ? "pt-2 border-t border-neutral-100 dark:border-neutral-800" : ""}`}>
              <span className="font-medium">{label as string}</span>
              <input type="checkbox" checked={val as boolean} onChange={e => (setVal as React.Dispatch<React.SetStateAction<boolean>>)(e.target.checked)} className="w-4 h-4 accent-indigo-600 rounded cursor-pointer" />
            </div>
          ))}
        </section>

        <section className="p-4 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 shadow-xs space-y-3">
          <h2 className="text-xs font-bold text-neutral-400 dark:text-neutral-500 tracking-wider flex items-center gap-1.5"><HardDrive className="w-3.5 h-3.5" /> 오프라인 샌드박스 & 캐시</h2>
          <div className="flex items-center justify-between text-xs pt-1">
            <button onClick={handleOfflineSync} disabled={isSyncing} className="px-3 py-1.5 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-lg font-bold flex items-center gap-1.5 disabled:opacity-50">
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`} /> 수동 동기화
            </button>
            <button onClick={handleClearCache} className="px-3 py-1.5 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 hover:bg-rose-100 rounded-lg font-bold flex items-center gap-1.5">
              <Trash2 className="w-3.5 h-3.5" /> 캐시 정리 ({cacheSize})
            </button>
          </div>
        </section>

        <section className="p-4 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 shadow-xs space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-bold text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5"><Info className="w-3.5 h-3.5 text-neutral-400" /> 서비스 정보</span>
            <span className="text-neutral-400 font-medium">코빌원 모바일 v3.2.0</span>
          </div>
          <div className="flex gap-4 text-neutral-500 pt-1 border-t border-neutral-100 dark:border-neutral-800 text-[11px]">
            <a href="#" className="hover:underline">이용약관</a>
            <a href="#" className="hover:underline">개인정보 처리방침</a>
          </div>
        </section>
      </main>
    </div>
  );
}
