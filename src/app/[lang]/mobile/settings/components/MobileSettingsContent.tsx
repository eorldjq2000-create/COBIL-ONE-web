"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from 'next/link';
import { useRouter, useParams } from "next/navigation";
import { ChevronLeft, User, ShieldCheck, Globe, Moon, Sun, Hand, HardDrive, Check, RefreshCw, Trash2, Zap } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { getRouteLocale } from "@/utils/locale";
import { useAppPreferences } from "@/hooks/settings/useAppPreferences";
import { useMobileQuickSettings } from "@/hooks/useMobileQuickSettings";
import { useOfflineSyncQueueContext } from "@/contexts/OfflineSyncQueueContext";
import MobileHeaderLogo from "@/components/mobile/MobileHeaderLogo";
import { toast } from "sonner";

export default function MobileSettingsContent() {
  const router = useRouter();
  const params = useParams();
  const lang = (params?.lang as string) || "ko";
  const { appUser } = useAuth();
  const { t, setLang } = useLanguage();
  const { theme, setTheme, swipeSensitivity, handleSaveSwipeSensitivity } = useAppPreferences();
  const { mounted: quickMounted, actions: quickActions, toggleAction } = useMobileQuickSettings();
  const { flushQueue, isOnline, pendingQueueCount } = useOfflineSyncQueueContext();

  const [cacheSize, setCacheSize] = useState<string>("");
  const [isSyncing, setIsSyncing] = useState(false);
  const syncing = useRef(false);

  useEffect(() => {
    updateCacheEstimate();
  }, []);

  const updateCacheEstimate = async () => {
    try {
      const estimate = await navigator.storage?.estimate();
      const usage = estimate?.usage;
      setCacheSize(typeof usage === 'number' && Number.isFinite(usage)
        ? `${(usage / (1024 * 1024)).toFixed(1)} MB` : '');
    } catch {
      setCacheSize("");
    }
  };

  const handleLangChange = (newLang: any) => {
    setLang(newLang);
    const currentPath = window.location.pathname;
    const targetSegment = getRouteLocale(newLang);
    const newPath = currentPath.replace(/^\/(ko|en|ja|jp|zh)/i, `/${targetSegment}`);
    if (newPath !== currentPath) router.push(newPath);
  };

  const handleManualSync = async () => {
    if (!isOnline || syncing.current) return;
    syncing.current = true;
    setIsSyncing(true);
    try {
      await flushQueue();
    } catch {
      toast.error(t("동기화 처리 중 오류가 발생했습니다."));
    } finally {
      syncing.current = false;
      setIsSyncing(false);
    }
  };

  const handleClearCache = async () => {
    if (typeof window !== "undefined" && "caches" in window) {
      try {
        const keys = await caches.keys();
        await Promise.all(keys.map(k => caches.delete(k)));
        await updateCacheEstimate();
        toast.success(t("모바일 캐시 데이터가 실제 삭제 정리되었습니다."));
      } catch {
        toast.error(t("캐시 정리 중 오류가 발생했습니다."));
      }
    } else {
      toast.error(t('auth.cacheUnavailable'));
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FB] dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100 font-jakarta pb-20 break-keep">
      <header className="sticky top-0 z-40 bg-[#F8F9FB]/90 dark:bg-neutral-950/90 backdrop-blur-xl px-4 py-3 flex items-center justify-between border-b border-neutral-200/60 dark:border-neutral-800">
        <div className="flex items-center gap-2">
          <button type="button" aria-label={t('auth.back')} onClick={() => router.back()} className="p-3 -ml-1 rounded-full hover:bg-neutral-200/60 dark:hover:bg-neutral-800 transition-colors focus-visible:ring-2">
            <ChevronLeft aria-hidden="true" className="w-5 h-5 text-neutral-700 dark:text-neutral-300" />
          </button>
          <MobileHeaderLogo />
        </div>
        <h1 className="text-base font-bold text-neutral-800 dark:text-neutral-200">{t("설정")}</h1>
      </header>

      <main className="p-4 space-y-4 max-w-lg mx-auto">
        <section className="p-4 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 shadow-xs flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-indigo-50 dark:bg-indigo-950/50 flex items-center justify-center text-indigo-600 dark:text-indigo-400 font-bold border border-indigo-100 dark:border-indigo-900">
              <User className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm">{appUser?.user_name || t("사원")}</span>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 font-semibold">{appUser?.rank || t("담당자")}</span>
              </div>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">{appUser?.company_name || t("코빌원")} · {appUser?.email}</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-extrabold px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
            <ShieldCheck aria-hidden="true" className="w-3.5 h-3.5" /> {appUser?.permission_level ?? t('auth.valueUnavailable')}
          </span>
        </section>

        {quickMounted && (
          <section className="p-4 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 shadow-xs space-y-3">
            <h2 className="text-xs font-bold text-neutral-400 dark:text-neutral-500 tracking-wider flex items-center gap-1.5"><Zap className="w-3.5 h-3.5 text-blue-500" /> {t("모바일 퀵 메뉴 커스텀")}</h2>
            <div className="space-y-2 pt-1">
              {quickActions.map(action => (
                <label key={action.id} className="flex items-center justify-between text-xs p-3 min-h-11 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl">
                  <span className="font-bold">{t(action.label)}</span>
                  <input type="checkbox" checked={action.enabled} onChange={() => toggleAction(action.id)} className="w-4 h-4 accent-blue-600 rounded cursor-pointer" />
                </label>
              ))}
            </div>
          </section>
        )}

        <section className="p-4 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 shadow-xs space-y-3">
          <h2 className="text-xs font-bold text-neutral-400 dark:text-neutral-500 tracking-wider flex items-center gap-1.5"><Globe className="w-3.5 h-3.5" /> {t("일반 & 화면 설정")}</h2>
          <div className="flex items-center justify-between text-xs pt-1">
            <span className="font-medium">{t("다국어 선택")}</span>
            <div className="flex gap-1 bg-neutral-100 dark:bg-neutral-800 p-1 rounded-lg">
              {[["KO", t("한국어")], ["EN", "EN"], ["JP", "JP"], ["ZH", "ZH"]].map(([code, label]) => (
                <button key={code} onClick={() => handleLangChange(code)} className={`px-2 py-1 min-h-11 rounded-md font-bold transition-colors hover:bg-neutral-200 dark:hover:bg-neutral-700 focus-visible:ring-2 ${lang.toUpperCase() === code ? "bg-white dark:bg-neutral-700 shadow-xs text-indigo-600 dark:text-indigo-400" : "text-neutral-500"}`}>{label}</button>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between text-xs pt-2 border-t border-neutral-100 dark:border-neutral-800">
            <span className="font-medium">{t("화면 테마 토글")}</span>
            <button onClick={() => setTheme(theme === "dark" ? "light" : "dark")} className="p-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5 font-bold">
              {theme === "dark" ? <Moon className="w-4 h-4 text-amber-400" /> : <Sun className="w-4 h-4 text-amber-500" />} {theme === "dark" ? t("다크 모드") : t("라이트 모드")}
            </button>
          </div>
        </section>

        <section className="p-4 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 shadow-xs space-y-3">
          <h2 className="text-xs font-bold text-neutral-400 dark:text-neutral-500 tracking-wider flex items-center gap-1.5"><Hand className="w-3.5 h-3.5" /> {t("스와이프 제스처 민감도 (Gesture)")}</h2>
          <div className="grid grid-cols-2 gap-2 pt-1">
            {[[t("높음 (30px)"), "30"], [t("보통 (50px)"), "medium"], [t("낮음 (80px)"), "80"], [t("끄기 (OFF)"), "off"]].map(([label, val]) => (
              <button key={val} onClick={() => handleSaveSwipeSensitivity(val)} className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-between transition-colors focus-visible:ring-2 ${swipeSensitivity === val ? "border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400" : "border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800"}`}>
                <span>{label}</span>
                {swipeSensitivity === val && <Check className="w-3.5 h-3.5" />}
              </button>
            ))}
          </div>
        </section>

        <section className="p-4 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 shadow-xs space-y-3">
          <h2 className="text-xs font-bold text-neutral-400 dark:text-neutral-500 tracking-wider flex items-center gap-1.5"><ShieldCheck className="w-3.5 h-3.5 text-indigo-500" /> {t("보안 & 감사 무결성")}</h2>
          <Link href={`/${lang}/settings/compliance/worm`}
            className="w-full p-3 bg-indigo-50/60 dark:bg-indigo-950/40 rounded-xl border border-indigo-100 dark:border-indigo-900 flex items-center justify-between text-xs font-bold text-indigo-600 dark:text-indigo-400"
          >
            <span>{t("WORM 감사 로그 조회")}</span>
            <ChevronLeft className="w-4 h-4 rotate-180" />
          </Link>
        </section>

        <section className="p-4 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 shadow-xs space-y-3">
          <h2 className="text-xs font-bold text-neutral-400 dark:text-neutral-500 tracking-wider flex items-center gap-1.5"><HardDrive className="w-3.5 h-3.5" /> {t("오프라인 샌드박스 & 캐시")}</h2>
          <p role="status" aria-live="polite">{!isOnline && t('auth.offline')} {pendingQueueCount}
            {' '}{pendingQueueCount > 0 ? t('auth.queuePending') : t('auth.queueEmpty')}</p>
          <div className="flex items-center justify-between text-xs pt-1">
            <button onClick={handleManualSync} disabled={isSyncing || !isOnline} className="px-3 py-3 bg-neutral-100 dark:bg-neutral-800 rounded-lg font-bold flex items-center gap-1.5 hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors focus-visible:ring-2">
              <RefreshCw aria-hidden="true" className={`w-3.5 h-3.5 motion-reduce:animate-none ${isSyncing ? "animate-spin" : ""}`} /> {t("수동 동기화")}
            </button>
            <button onClick={handleClearCache} className="px-3 py-1.5 bg-rose-50 dark:bg-rose-950/40 text-rose-600 font-bold flex items-center gap-1.5 hover:bg-rose-100 dark:hover:bg-rose-950/60 transition-colors">
              <Trash2 className="w-3.5 h-3.5" /> {t("캐시 정리")}{cacheSize ? ` (${cacheSize})` : ""}
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
