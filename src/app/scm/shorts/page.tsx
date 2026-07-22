"use client";

import React from "react";
import DetailDashboardTemplate from "@/components/common/DetailDashboardTemplate";
import ScmShortsTimelineWidget from "@/components/SCM/ScmShortsTimelineWidget";
import { Package, Truck, ShieldCheck, ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useLanguage } from "@/contexts/LanguageContext";

export default function ScmShortsDashboardPage() {
  const { t } = useLanguage();

  return (
    <div className="min-h-screen bg-neutral-950 text-white p-4 space-y-6">
      <div className="max-w-4xl mx-auto flex items-center justify-between py-2 border-b border-neutral-800">
        <div className="flex items-center gap-3">
          <Link href="/scm" className="p-2 bg-neutral-900 rounded-xl hover:bg-neutral-800 transition">
            <ArrowLeft className="w-5 h-5 text-neutral-400" />
          </Link>
          <div>
            <span className="text-xs font-bold text-blue-400 uppercase tracking-wider">{t('B2B 숏츠형 물류 뷰어')}</span>
            <h1 className="text-xl font-black">{t('sub.scm.dashboard')} (Shorts)</h1>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto space-y-8 snap-y snap-mandatory overflow-y-auto max-h-[calc(100vh-100px)] custom-scrollbar">
        <DetailDashboardTemplate
          id="scm-item-01"
          headerWidget={
            <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-5 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-blue-950 text-blue-400 rounded-xl flex items-center justify-center font-bold">
                  <Package className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base">물류 수불 번호 #SCM-2026-0792</h3>
                  <p className="text-xs text-neutral-400">인천 메인창고 ➔ 부산 1지점 배송</p>
                </div>
              </div>
              <span className="px-3 py-1 bg-emerald-950 text-emerald-400 rounded-full text-xs font-bold border border-emerald-800">
                ✓ {t('정상 검수완료')}
              </span>
            </div>
          }
          progressWidget={
            <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-5">
              <div className="flex justify-between items-center mb-2 text-xs font-bold text-neutral-300">
                <span>{t('배송 진행률')}</span>
                <span className="text-blue-400">75%</span>
              </div>
              <div className="w-full bg-neutral-800 h-2.5 rounded-full overflow-hidden">
                <div className="bg-blue-500 h-full rounded-full w-[75%]" />
              </div>
            </div>
          }
          auditLogWidget={<ScmShortsTimelineWidget />}
        />
      </div>
    </div>
  );
}
