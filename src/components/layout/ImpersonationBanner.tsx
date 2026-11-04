"use client";

import React, { useEffect, useState } from "react";
import { Eye, XCircle } from "lucide-react";
import { auth } from "@/lib/firebase";
import { signOut } from "firebase/auth";
import { useLanguage } from "@/contexts/LanguageContext";

interface ImpersonationBannerProps {
  forceVisible?: boolean;
}

export default function ImpersonationBanner({ forceVisible = false }: ImpersonationBannerProps) {
  const { t } = useLanguage();
  const [isImpersonated, setIsImpersonated] = useState(forceVisible);
  const [isEnding, setIsEnding] = useState(false);

  useEffect(() => {
    if (forceVisible) {
      setIsImpersonated(true);
      return;
    }
    const unsubscribe = auth.onIdTokenChanged(async (user) => {
      if (!user) {
        setIsImpersonated(false);
        return;
      }
      try {
        const tokenResult = await user.getIdTokenResult();
        setIsImpersonated(Boolean(tokenResult.claims?.imp));
      } catch {
        setIsImpersonated(false);
      }
    });
    return () => unsubscribe();
  }, [forceVisible]);

  const handleEndSession = async () => {
    if (isEnding) return;
    setIsEnding(true);
    try {
      await fetch("/api/settings/support-access/end", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      await signOut(auth);
      window.location.href = "/";
    } catch (e) {
      console.error("Failed to end impersonation session:", e);
      setIsEnding(false);
    }
  };

  if (!isImpersonated) return null;

  return (
    <div className="sticky top-0 z-[9999] w-full bg-amber-500 text-amber-950 px-4 py-2 flex items-center justify-between text-sm font-semibold shadow-md">
      <div className="flex items-center gap-2">
        <Eye className="w-4 h-4 shrink-0 animate-pulse text-amber-900" />
        <span>{t('지원팀이 화면을 열람 중입니다 (읽기 전용)')}</span>
      </div>
      <button
        onClick={handleEndSession}
        disabled={isEnding}
        className="px-3 py-1 bg-amber-950 text-white rounded-md text-xs hover:bg-black transition-colors flex items-center gap-1 shrink-0 disabled:opacity-50"
      >
        <XCircle className="w-3.5 h-3.5" />
        <span>{isEnding ? t('종료 중...') : t('열람 종료')}</span>
      </button>
    </div>
  );
}
