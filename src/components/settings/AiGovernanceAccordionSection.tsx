"use client";

import React, { useState } from "react";
import { ShieldCheck, Cpu, Bot, Lock, Sparkles, ChevronDown, ChevronUp } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

export default function AiGovernanceAccordionSection() {
  const { t } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);

  return (
    <section className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm overflow-hidden transition">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full p-6 flex items-center justify-between hover:bg-neutral-50 dark:hover:bg-neutral-850 transition text-left"
      >
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-purple-50 dark:bg-purple-950 text-purple-600 rounded-xl">
            <Bot className="w-6 h-6" />
          </div>
          <div>
            <h3 className="font-extrabold text-base text-neutral-900 dark:text-white flex items-center gap-2">
              {t('🛡️ AI 가버넌스 & 사내 프롬프트 보안 정책')}
              <span className="px-2 py-0.5 bg-purple-100 dark:bg-purple-900/50 text-purple-600 dark:text-purple-300 text-[10px] font-black rounded-md">
                SECURITY
              </span>
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              {t('전사 AI 토큰 사용 감사, 사내 민감 데이터(주민번호/계좌) 필터링 룰 및 보안 준수 정책')}
            </p>
          </div>
        </div>
        {isOpen ? <ChevronUp className="w-5 h-5 text-neutral-400" /> : <ChevronDown className="w-5 h-5 text-neutral-400" />}
      </button>

      {isOpen && (
        <div className="p-6 pt-0 border-t border-neutral-100 dark:border-neutral-800 space-y-4 animate-in fade-in duration-200 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-4">
            <div className="p-3.5 bg-neutral-50 dark:bg-neutral-950 rounded-xl border border-neutral-200 dark:border-neutral-800">
              <span className="font-bold text-neutral-700 dark:text-neutral-300 block mb-1">
                {t('🔒 민감 데이터 자동 마스킹')}
              </span>
              <p className="text-neutral-500">
                {t('AI에 보내는 질문 속 주민등록번호·카드번호·계좌번호(패턴 기준)를 자동으로 가립니다')}
              </p>
            </div>
            <div className="p-3.5 bg-neutral-50 dark:bg-neutral-950 rounded-xl border border-neutral-200 dark:border-neutral-800">
              <span className="font-bold text-neutral-700 dark:text-neutral-300 block mb-1">
                {t('⚡ 전사 AI 토큰 쿼터 캡')}
              </span>
              <p className="text-neutral-500">
                {t('사원 1인당 하루 기본 1,000 토큰까지 사용할 수 있습니다(회사 설정으로 조정, 0이면 무제한). 사용 이력은 AI 사용량 화면에서 확인합니다')}
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
