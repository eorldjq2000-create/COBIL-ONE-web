"use client";

import React from "react";
import { MessageSquare, FileCheck2, Clock, Sparkles } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

export default function RoadmapComingSoonSection() {
  const { t } = useLanguage();

  return (
    <div className="p-5 rounded-2xl bg-neutral-900 text-white space-y-4 shadow-lg border border-neutral-800">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-blue-400 animate-pulse" />
          <h3 className="font-extrabold text-sm text-white">
            {t('코빌원 ERP 차세대 기능 업데이트 예정 (Coming Soon)')}
          </h3>
        </div>
        <span className="px-2.5 py-0.5 bg-blue-600/30 text-blue-300 rounded-full text-[10px] font-bold border border-blue-500/30">
          {t('Phase 2 개발 로드맵')}
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div className="p-3 bg-neutral-800/80 rounded-xl border border-neutral-700 space-y-1.5">
          <div className="flex items-center gap-2 text-blue-400 font-extrabold">
            <MessageSquare className="w-4 h-4" />
            <span>{t('📱 카카오 알림톡 / 슬랙(Slack) 연동 웹훅 비서')}</span>
          </div>
          <p className="text-[11px] text-neutral-400 font-normal leading-relaxed">
            {t('1초 결재 승인 버튼 알림톡, 적정 재고 이하 자동 발주 알림, 급여명세서 카카오톡 보안 발송이 순차 제공됩니다.')}
          </p>
        </div>

        <div className="p-3 bg-neutral-800/80 rounded-xl border border-neutral-700 space-y-1.5">
          <div className="flex items-center gap-2 text-emerald-400 font-extrabold">
            <FileCheck2 className="w-4 h-4" />
            <span>{t('📄 원클릭 전자세금계산서 & 전자계약 (B2B 완결)')}</span>
          </div>
          <p className="text-[11px] text-neutral-400 font-normal leading-relaxed">
            {t('SCM 출하 확정 시 국세청 동시 전송 전자세금계산서 및 카카오 서명 모바일 근로계약서 기능이 탑재됩니다.')}
          </p>
        </div>
      </div>
    </div>
  );
}
