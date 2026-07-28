"use client";

import React, { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/contexts/LanguageContext";

interface DetailDashboardTemplateProps {
  id?: string;
  headerWidget?: React.ReactNode;
  progressWidget?: React.ReactNode;
  relationWidget?: React.ReactNode;
  auditLogWidget?: React.ReactNode;
  children?: React.ReactNode;
  onViewed?: () => void;
}

export default function DetailDashboardTemplate({
  id,
  headerWidget,
  progressWidget,
  relationWidget,
  auditLogWidget,
  children,
  onViewed
}: DetailDashboardTemplateProps) {
  const router = useRouter();
  const { t } = useLanguage();
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!id || !sectionRef.current) return;
    let timer: NodeJS.Timeout | null = null;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
            if (timer) clearTimeout(timer);
            // 50ms 디바운싱: 빠른 관성 스크롤 중 History Queue 병목 원천 차단
            timer = setTimeout(() => {
              if (typeof window !== "undefined") {
                const url = new URL(window.location.href);
                url.searchParams.set("detail", id);
                router.replace(url.toString(), { scroll: false });
                window.dispatchEvent(new CustomEvent('snap-route-changed'));
              }
              onViewed?.();
            }, 50);
          }
        });
      },
      { threshold: 0.5 }
    );

    observer.observe(sectionRef.current);
    return () => {
      if (timer) clearTimeout(timer);
      observer.disconnect();
    };
  }, [id, onViewed]);

  return (
    <section
      ref={sectionRef}
      style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
      className="w-full min-h-[calc(100vh-4rem)] p-4 md:p-6 bg-gray-50 dark:bg-neutral-950 flex flex-col gap-4 border-b border-gray-200 dark:border-neutral-800"
    >
      {/* 1. Header Widget (상태 및 핵심 메타 뱃지) */}
      {headerWidget && (
        <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-4 shadow-sm">
          {headerWidget}
        </div>
      )}

      {/* 2. Progress Widget (공정 및 진척 바) */}
      {progressWidget && (
        <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-4 shadow-sm">
          {progressWidget}
        </div>
      )}

      {/* 3. Main Content & Relation Widget (고밀도 오버플로우 격리 영역) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 flex-1">
        <div className="lg:col-span-2 space-y-4">
          {children}
          {/* overscroll-behavior-y: contain과 overflow-y: auto를 동시 선언하여 체이닝 튐 차단 */}
          {relationWidget && (
            <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-4 shadow-sm max-h-[350px] overflow-y-auto overscroll-y-contain">
              <h3 className="text-xs font-bold text-gray-500 mb-2">{t('app.relationWidgetTitle') || "관련 첨부자료 및 코멘트"}</h3>
              {relationWidget}
            </div>
          )}
        </div>

        {/* 4. Audit Log Widget (타임라인 이력) */}
        <div className="lg:col-span-1">
          {auditLogWidget && (
            <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-4 shadow-sm h-full max-h-[500px] overflow-y-auto overscroll-y-contain">
              <h3 className="text-xs font-bold text-gray-500 mb-3">{t('app.auditLogTitle') || "진행 타임라인 이력"}</h3>
              {auditLogWidget}
            </div>
          )}
        </div>
      </div>

      {/* 바닥 여유 스페이서 */}
      <div className="h-[200px] shrink-0 w-full" />
    </section>
  );
}
