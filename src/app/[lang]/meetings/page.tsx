"use client";

import React, { useState, useEffect, Suspense } from "react";
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { Calendar, Video, Sparkles, Clock, Users, Plus, Play, X, ArrowRight } from "lucide-react";
import { toast } from "sonner";
import Link from "next/link";
import { db } from "@/lib/firebase";
import { collection, query, onSnapshot, addDoc, serverTimestamp, orderBy } from "firebase/firestore";

interface MeetingItem {
  id: string;
  title: string;
  time: string;
  host: string;
  status: "ongoing" | "completed";
  aiSummary?: string;
  date: string;
}

function MeetingsContent() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  
  const todayKST = new Date(new Date().getTime() + 9 * 60 * 60 * 1000).toISOString().split("T")[0];
  const [selectedDate, setSelectedDate] = useState(todayKST);
  const [meetings, setMeetings] = useState<MeetingItem[]>([]);
  const [loading, setLoading] = useState(true);

  // 모달 상태
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newTime, setNewTime] = useState("14:00 - 15:00");
  const [newHost, setNewHost] = useState(appUser?.user_name || "담당자");

  useEffect(() => {
    if (!appUser?.company_code) return;
    const cc = appUser.company_code;

    const q = query(
      collection(db, "Companies", cc, "Meetings"),
      orderBy("created_at", "desc")
    );

    const unsub = onSnapshot(q, (snap) => {
      const docs = snap.docs.map((doc) => ({
        id: doc.id,
        ...doc.data()
      })) as MeetingItem[];
      setMeetings(docs);
      setLoading(false);
    }, (err) => {
      console.error("Meetings subscribe error:", err);
      setLoading(false);
    });

    return () => unsub();
  }, [appUser?.company_code]);

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !appUser?.company_code) return;

    try {
      await addDoc(collection(db, "Companies", appUser.company_code, "Meetings"), {
        title: newTitle,
        time: newTime,
        host: newHost,
        status: "ongoing",
        date: selectedDate,
        aiSummary: "WebSpeech AI 실시간 회의록 대기 중입니다.",
        created_at: serverTimestamp()
      });

      toast.success(t("새 온라인 회의 룸이 성공적으로 개설되었습니다."));
      setIsModalOpen(false);
      setNewTitle("");
    } catch (err: any) {
      toast.error("회의 룸 생성 실패: " + err.message);
    }
  };

  const filteredMeetings = meetings.filter(m => m.date === selectedDate || !m.date);

  return (
    <main className="w-full max-w-7xl mx-auto p-4 md:p-8 space-y-6 min-h-screen">
      {/* 헤더 */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 rounded-2xl shadow-sm">
        <div>
          <h1 className="text-2xl md:text-3xl font-black text-neutral-900 dark:text-white flex items-center gap-3">
            <Video className="w-8 h-8 text-blue-600" />
            {t('온라인 회의 (AI 캘린더)')}
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
            {t('실시간 온라인 회의 룸 개설 및 WebSpeech AI 자동 회의록 연동 대시보드')}
          </p>
        </div>

        <button
          onClick={() => setIsModalOpen(true)}
          className="px-5 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl shadow-lg shadow-blue-500/20 flex items-center gap-2 transition shrink-0"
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
            {t('일정 선택 캘린더')}
          </h3>
          <div className="grid grid-cols-7 gap-2 text-center text-xs font-bold text-neutral-400 pt-2 border-t border-neutral-200 dark:border-neutral-800">
            <span>{t('meetings.sun')}</span><span>{t('meetings.mon')}</span><span>{t('meetings.tue')}</span><span>{t('meetings.wed')}</span><span>{t('meetings.thu')}</span><span>{t('meetings.fri')}</span><span>{t('meetings.sat')}</span>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-xs font-bold">
            {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => {
              const dateStr = `2026-07-${day < 10 ? "0" + day : day}`;
              const isSelected = dateStr === selectedDate;
              return (
                <button
                  key={day}
                  onClick={() => setSelectedDate(dateStr)}
                  className={`p-2.5 rounded-xl transition ${
                    isSelected
                      ? "bg-blue-600 text-white font-black shadow-md"
                      : "hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-300"
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>
        </div>

        {/* 우측: 선택 일자 회의 목록 & AI 회의록 */}
        <div className="lg:col-span-2 space-y-4">
          <h3 className="font-extrabold text-lg text-neutral-800 dark:text-white flex items-center justify-between">
            <span>📅 {selectedDate} 예약 회의 목록</span>
            <span className="text-xs text-blue-500 font-bold">총 {filteredMeetings.length}건</span>
          </h3>

          <div className="space-y-3">
            {filteredMeetings.map((m) => {
              const isOngoing = m.status === "ongoing";
              return (
                <div key={m.id} className="p-5 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm space-y-3 hover:border-blue-300 dark:hover:border-blue-800 transition">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <Video className="w-5 h-5 text-purple-500 shrink-0" />
                      <h4 className="font-extrabold text-base text-neutral-900 dark:text-white truncate">{m.title}</h4>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className={`px-3 py-1 text-xs font-black rounded-full ${
                        isOngoing 
                          ? "bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 animate-pulse"
                          : "bg-neutral-100 dark:bg-neutral-800 text-neutral-500"
                      }`}>
                        {isOngoing ? t('진행중') : t('완료')}
                      </span>
                      <Link
                        href={`/meetings/${m.id}`}
                        className="flex items-center gap-1.5 px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-sm transition"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        {t('입장하기')}
                      </Link>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 text-xs text-neutral-500 font-bold">
                    <span className="flex items-center gap-1"><Clock className="w-4 h-4" /> {m.time}</span>
                    <span className="flex items-center gap-1"><Users className="w-4 h-4" /> 주관: {m.host}</span>
                  </div>

                  {/* AI 자동 회의록 카드 */}
                  <div className="p-3 bg-neutral-50 dark:bg-neutral-950 rounded-xl border border-neutral-200 dark:border-neutral-850 flex items-start gap-2 text-xs">
                    <Sparkles className="w-4 h-4 text-purple-500 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold text-purple-600 dark:text-purple-400">{t('AI 회의록 요약')}: </span>
                      <span className="text-neutral-600 dark:text-neutral-400">{m.aiSummary || t('실시간 AI 녹취 및 요약 대기 중')}</span>
                    </div>
                  </div>
                </div>
              );
            })}

            {filteredMeetings.length === 0 && !loading && (
              <div className="p-12 text-center bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl">
                <Video className="w-12 h-12 text-neutral-300 dark:text-neutral-700 mx-auto mb-3" />
                <p className="text-sm text-neutral-500 font-bold">{t('선택된 날짜에 개설된 회의 룸이 없습니다.')}</p>
                <p className="text-xs text-neutral-400 mt-1">{t('상단의 [새 회의 룸 개설] 버튼을 눌러 회의를 시작해 보세요.')}</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 새 회의 룸 개설 모달 */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 w-full max-w-md shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-3">
              <h3 className="font-black text-lg text-neutral-900 dark:text-white flex items-center gap-2">
                <Video className="w-5 h-5 text-blue-600" />
                {t('새 온라인 회의 룸 개설')}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className="text-neutral-400 hover:text-neutral-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateRoom} className="space-y-4 text-xs font-bold">
              <div>
                <label className="text-neutral-500 block mb-1">{t('회의 안건 / 제목')}</label>
                <input
                  type="text"
                  required
                  placeholder="예: 3분기 지점별 수발주 및 세무 룰 점검"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-neutral-900 dark:text-white focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-neutral-500 block mb-1">{t('진행 시간')}</label>
                  <input
                    type="text"
                    value={newTime}
                    onChange={(e) => setNewTime(e.target.value)}
                    className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-neutral-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="text-neutral-500 block mb-1">{t('주관자')}</label>
                  <input
                    type="text"
                    value={newHost}
                    onChange={(e) => setNewHost(e.target.value)}
                    className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-neutral-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 py-3 bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 font-bold rounded-xl"
                >
                  {t('취소')}
                </button>
                <button
                  type="submit"
                  className="flex-1 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl shadow-md"
                >
                  {t('회의 룸 개설')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}

export default function MeetingsPage() {
  const { t } = useLanguage();
  return (
    <SubscriptionGuard moduleId="core">
      <Suspense fallback={<div className="p-8 text-center text-gray-400">{t('로딩 중...')}</div>}>
        <MeetingsContent />
      </Suspense>
    </SubscriptionGuard>
  );
}
