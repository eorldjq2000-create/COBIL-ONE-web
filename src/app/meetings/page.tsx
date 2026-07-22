"use client";

import React, { useState } from "react";
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { Calendar, Video, Sparkles, Clock, Users, Plus, Play } from "lucide-react";
import { toast } from "sonner";

export default function MeetingsPage() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [selectedDate, setSelectedDate] = useState("2026-07-22");

  const meetings = [
    { id: 1, title: "전사 7대 ERP 모듈 출시 전략 회의", time: "10:00 - 11:30", host: "김대표", status: "완료", aiSummary: "1번 스마트 물류 3D 랙 및 2번 Master 통제 센터 정상 마운트 승인 완료." },
    { id: 2, title: "지점별 수발주 및 세무 가산세 룰 점검", time: "14:00 - 15:00", host: "이이사", status: "진행예정", aiSummary: "실시간 WebSpeech STT AI 회의록 대기 중." },
  ];

  return (
    <SubscriptionGuard moduleId="core">
      <main className="w-full max-w-7xl mx-auto p-4 md:p-8 space-y-6 min-h-screen">
        {/* 헤더 */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 rounded-2xl shadow-sm">
          <div>
            <h1 className="text-2xl md:text-3xl font-black text-neutral-900 dark:text-white flex items-center gap-3">
              <Calendar className="w-8 h-8 text-blue-600" />
              {t('nav.meetings') || '온라인 회의 (AI 캘린더 대시보드)'}
            </h1>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
              {t('캘린더 일정 선택 및 실시간 온라인 회의 룸 참여, WebSpeech AI 회의록 자동 생성 전표 연동.')}
            </p>
          </div>

          <button
            onClick={() => toast.info("새 회의 개설 룸이 생성되었습니다.")}
            className="px-5 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl shadow-lg shadow-blue-500/20 flex items-center gap-2 transition"
          >
            <Plus className="w-5 h-5" />
            {t('새 회의 룸 개설')}
          </button>
        </div>

        {/* 캘린더 & 일정 메인 Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* 좌측: 캘린더 인터페이스 */}
          <div className="lg:col-span-1 bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm space-y-4">
            <h3 className="font-extrabold text-base text-neutral-800 dark:text-white flex items-center gap-2">
              <Calendar className="w-5 h-5 text-blue-500" />
              {t('2026년 7월 일정 캘린더')}
            </h3>
            <div className="grid grid-cols-7 gap-2 text-center text-xs font-bold text-neutral-400 pt-2 border-t border-neutral-200 dark:border-neutral-800">
              <span>일</span><span>월</span><span>화</span><span>수</span><span>목</span><span>금</span><span>토</span>
            </div>
            <div className="grid grid-cols-7 gap-1 text-center text-xs font-bold">
              {Array.from({ length: 31 }, (_, i) => i + 1).map(day => (
                <button
                  key={day}
                  onClick={() => setSelectedDate(`2026-07-${day < 10 ? '0' + day : day}`)}
                  className={`p-2.5 rounded-xl transition ${
                    day === 22
                      ? "bg-blue-600 text-white font-black shadow-md"
                      : "hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-300"
                  }`}
                >
                  {day}
                </button>
              ))}
            </div>
          </div>

          {/* 우측: 선택 일자 회의 목록 & AI 회의록 */}
          <div className="lg:col-span-2 space-y-4">
            <h3 className="font-extrabold text-lg text-neutral-800 dark:text-white flex items-center justify-between">
              <span>📅 {selectedDate} 예약 회의 목록</span>
              <span className="text-xs text-blue-500 font-bold">총 {meetings.length}건 등록</span>
            </h3>

            <div className="space-y-3">
              {meetings.map(m => (
                <div key={m.id} className="p-5 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Video className="w-5 h-5 text-purple-500" />
                      <h4 className="font-extrabold text-base text-neutral-900 dark:text-white">{m.title}</h4>
                    </div>
                    <span className="px-3 py-1 bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 text-xs font-black rounded-full">
                      {m.status}
                    </span>
                  </div>

                  <div className="flex items-center gap-4 text-xs text-neutral-500 font-bold">
                    <span className="flex items-center gap-1"><Clock className="w-4 h-4" /> {m.time}</span>
                    <span className="flex items-center gap-1"><Users className="w-4 h-4" /> 주관: {m.host}</span>
                  </div>

                  {/* AI 자동 회의록 카드 */}
                  <div className="p-3 bg-neutral-50 dark:bg-neutral-950 rounded-xl border border-neutral-200 dark:border-neutral-850 flex items-start gap-2 text-xs">
                    <Sparkles className="w-4 h-4 text-purple-500 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold text-purple-600 dark:text-purple-400 block mb-0.5">{t('AI 회의록 자동 요약')}</span>
                      <p className="text-neutral-600 dark:text-neutral-400">{m.aiSummary}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </main>
    </SubscriptionGuard>
  );
}
