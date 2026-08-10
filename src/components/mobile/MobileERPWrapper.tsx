"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ChevronLeft, Home, Sparkles } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface MobileERPWrapperProps {
  children: React.ReactNode;
  title?: string;
}

export default function MobileERPWrapper({ children, title }: MobileERPWrapperProps) {
  const { t, lang } = useLanguage();
  const params = useParams();
  const currentLang = (params?.lang as string) || lang || "ko";
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const checkMobile = () => {
      const userAgent = typeof window !== "undefined" ? window.navigator.userAgent : "";
      const mobileRegex = /Mobile|Android|iP(hone|od|ad)|IEMobile|BlackBerry|Kindle|Silk-Accelerated|(hpw|web)OS|Opera M(obi|ini)/i;
      const isMobileSize = window.innerWidth <= 1024;
      setIsMobile(mobileRegex.test(userAgent) || isMobileSize);
    };

    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  if (!isMobile) {
    return <>{children}</>;
  }

  return (
    <div className="w-full min-h-screen bg-neutral-50 dark:bg-neutral-950 pb-20">
      {/* Mobile ERP Header Banner */}
      <div className="sticky top-0 z-30 bg-white/90 dark:bg-neutral-900/90 backdrop-blur-md border-b border-neutral-200 dark:border-neutral-800 px-4 py-2.5 flex items-center justify-between shadow-sm">
        <Link
          href={`/${currentLang}/mobile/dashboard`}
          prefetch={false}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 px-3 py-1.5 rounded-full active:scale-95 transition-transform border border-blue-200/60 dark:border-blue-800/50"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>{t("모바일 대시보드")}</span>
        </Link>

        {title && (
          <span className="text-xs font-bold text-neutral-700 dark:text-neutral-300 truncate max-w-[150px]">
            {title}
          </span>
        )}

        <Link
          href={`/${currentLang}/mobile/dashboard`}
          prefetch={false}
          className="p-1.5 text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
        >
          <Home className="w-4 h-4" />
        </Link>
      </div>

      {/* Horizontal Scroll Safe Container for Desktop ERP Tables */}
      <div className="w-full overflow-x-auto p-2 sm:p-4">
        <div className="min-w-[640px] md:min-w-full">
          {children}
        </div>
      </div>
    </div>
  );
}
