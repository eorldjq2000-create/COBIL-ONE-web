"use client";

import { useState } from "react";
import { auth, db } from "@/lib/firebase";
import { collection, addDoc, serverTimestamp } from "firebase/firestore";
import { useAuth } from "@/contexts/AuthContext";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon, Plus, Trash2, Pencil, Globe, Video } from "lucide-react";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";
import { useCompanyEvents, CompanyEvent } from "@/hooks/useCompanyEvents";
import { logCollaborationActivity } from "@/lib/collaborationActivity";

const COLORS = [
  { id: "blue", class: "bg-blue-500", label: "파랑 (일반)" },
  { id: "red", class: "bg-red-500", label: "빨강 (중요/출고)" },
  { id: "green", class: "bg-emerald-500", label: "초록 (입고/완료)" },
  { id: "orange", class: "bg-orange-500", label: "주황 (주의/대기)" },
  { id: "purple", class: "bg-purple-500", label: "보라 (기타)" },
];

export default function CompanyCalendar() {
  const router = useRouter();
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const { events } = useCompanyEvents();
  const [currentDate, setCurrentDate] = useState(new Date());

  // Modal state
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newEventTitle, setNewEventTitle] = useState("");
  const [newEventDesc, setNewEventDesc] = useState("");
  const [newEventStartDate, setNewEventStartDate] = useState("");
  const [newEventEndDate, setNewEventEndDate] = useState("");
  const [newEventColor, setNewEventColor] = useState("purple");
  const [isMeetingRoom, setIsMeetingRoom] = useState(false);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);

  const getDaysInMonth = (year: number, month: number) => new Date(year, month + 1, 0).getDate();
  const getFirstDayOfMonth = (year: number, month: number) => new Date(year, month, 1).getDay();

  const prevMonth = () => {
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1));
  };

  const nextMonth = () => {
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1));
  };

  const handleDayClick = (day: number) => {
    const dateStr = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    setSelectedDate(dateStr);
    setNewEventStartDate(dateStr);
    setNewEventEndDate(dateStr);
    setEditingEventId(null);
    setNewEventTitle("");
    setNewEventDesc("");
    setNewEventColor("purple");
    setIsMeetingRoom(false);
    setIsModalOpen(true);
  };

  const handleEditClick = (ev: CompanyEvent) => {
    setEditingEventId(ev.id);
    setNewEventTitle(ev.title);
    setNewEventDesc(ev.description || "");
    setNewEventStartDate(ev.date);
    setNewEventEndDate(ev.end_date || ev.date);
    setNewEventColor(ev.color);
    setIsMeetingRoom(Boolean(ev.is_meeting));
  };

  const handleSaveEvent = async () => {
    const company_code = appUser?.company_code;
    if (!newEventTitle.trim()) {
      toast.error("전사 일정 제목을 입력해 주세요.");
      return;
    }
    if (!newEventStartDate) {
      toast.error("시작 일자를 선택해 주세요.");
      return;
    }
    if (!company_code) {
      toast.error("회사 정보가 확인되지 않습니다.");
      return;
    }

    try {
      let createdMeetingId: string | undefined = undefined;

      // 신규 등록 + 화상회의 연결 체크 시 Meetings 문서 먼저 선 생성 (status="ongoing")
      if (!editingEventId && isMeetingRoom) {
        const meetingRef = await addDoc(collection(db, "Companies", company_code, "Meetings"), {
          title: newEventTitle.trim(),
          time: "종일",
          host: appUser?.user_name || "담당자",
          status: "ongoing",
          date: newEventStartDate,
          aiSummary: "WebSpeech AI 실시간 회의록 대기 중입니다.",
          created_at: serverTimestamp(),
        });
        createdMeetingId = meetingRef.id;
      }

      const token = await auth.currentUser?.getIdToken();
      const res = await fetch("/api/collaboration/calendar", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          action: editingEventId ? "update" : "create",
          eventId: editingEventId,
          eventData: {
            title: newEventTitle.trim(),
            description: newEventDesc.trim(),
            date: newEventStartDate,
            end_date: newEventEndDate || newEventStartDate,
            color: newEventColor,
            branch_id: "공통", // 전사 공유 일정으로 자동 설정
            ...(isMeetingRoom && createdMeetingId ? { is_meeting: true, meeting_id: createdMeetingId } : {}),
          },
        }),
      });
      if (!res.ok) throw new Error("API failed");

      // 신규 등록 시에만 활동 로그 기록 (수정 제외)
      if (!editingEventId) {
        logCollaborationActivity(company_code, {
          type: "EVENT_CREATED",
          actor_name: appUser?.user_name || "사용자",
          target_title: newEventTitle.trim(),
          branch_id: "공통",
        }).catch(console.error);
      }

      toast.success(editingEventId ? "전사 일정이 수정되었습니다." : "전사 공개 일정이 등록되었습니다.");
      if (editingEventId) setEditingEventId(null);
      setNewEventTitle("");
      setNewEventDesc("");
      setNewEventStartDate(selectedDate || "");
      setNewEventEndDate(selectedDate || "");
      setNewEventColor("purple");
      setIsModalOpen(false);
    } catch (error: any) {
      console.error("전사 일정 저장 오류:", error);
      toast.error(error?.message || "전사 일정 저장 실패");
    }
  };

  const handleDeleteEvent = async (eventId: string) => {
    if (!confirm("이 전사 일정을 삭제하시겠습니까?")) return;
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch(`/api/dashboard/events?eventId=${eventId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Failed to delete event");
      toast.success("전사 일정이 삭제되었습니다.");
    } catch (error) {
      console.error(error);
      toast.error("삭제 실패");
    }
  };

  // Generate Calendar Grid
  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const daysInMonth = getDaysInMonth(year, month);
  const firstDay = getFirstDayOfMonth(year, month);

  const days = [];
  for (let i = 0; i < firstDay; i++) days.push(null);
  for (let i = 1; i <= daysInMonth; i++) days.push(i);

  const weeks = [];
  let currentWeek = [];
  days.forEach((day, index) => {
    currentWeek.push(day);
    if (currentWeek.length === 7 || index === days.length - 1) {
      while (currentWeek.length < 7) currentWeek.push(null);
      weeks.push(currentWeek);
      currentWeek = [];
    }
  });

  const dayNames = ["일", "월", "화", "수", "목", "금", "토"];

  const selectedDateEvents = events.filter((e) => {
    const end = e.end_date || e.date;
    return selectedDate && selectedDate >= e.date && selectedDate <= end;
  });

  return (
    <section className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm overflow-y-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-neutral-200 dark:border-neutral-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-purple-50 dark:bg-purple-900/30 text-purple-600 rounded-xl">
            <Globe className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-extrabold text-neutral-900 dark:text-white flex items-center gap-2">
              {t('sub.collaboration.calendar') || '회사 달력'}
              <span className="text-xs px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 font-bold">
                {t('전사 공개 일정')}
              </span>
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              {t('모든 지점 및 전사 임직원에게 공유되는 공식 전사 행사 및 일정 관리')}
            </p>
          </div>
        </div>
      </div>

      {/* Calendar Navigation */}
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-bold flex items-center gap-2 text-neutral-900 dark:text-neutral-100">
          <CalendarIcon className="w-5 h-5 text-purple-500" />
          {year}년 {month + 1}월
        </h3>
        <div className="flex items-center gap-2">
          <button onClick={prevMonth} className="p-2 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 transition">
            <ChevronLeft className="w-4 h-4 text-neutral-600 dark:text-neutral-300" />
          </button>
          <button onClick={() => setCurrentDate(new Date())} className="px-3 py-1.5 text-xs font-bold rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition">
            오늘
          </button>
          <button onClick={nextMonth} className="p-2 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 transition">
            <ChevronRight className="w-4 h-4 text-neutral-600 dark:text-neutral-300" />
          </button>
        </div>
      </div>

      {/* Calendar Grid */}
      <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
        <div className="grid grid-cols-7 bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-800 text-center font-bold text-xs py-2.5 text-neutral-600 dark:text-neutral-400">
          {dayNames.map((name, i) => (
            <div key={name} className={i === 0 ? "text-red-500" : i === 6 ? "text-blue-500" : ""}>
              {name}
            </div>
          ))}
        </div>

        <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
          {weeks.map((week, wIdx) => (
            <div key={wIdx} className="grid grid-cols-7 divide-x divide-neutral-200 dark:divide-neutral-800 min-h-[90px]">
              {week.map((day, dIdx) => {
                if (!day) return <div key={dIdx} className="bg-neutral-50/50 dark:bg-neutral-900/30 p-2" />;

                const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
                const isToday = new Date().toISOString().slice(0, 10) === dateStr;

                const dayEvents = events.filter((e) => {
                  const end = e.end_date || e.date;
                  return dateStr >= e.date && dateStr <= end;
                });

                return (
                  <div
                    key={dIdx}
                    onClick={() => handleDayClick(day)}
                    className={`p-2 transition cursor-pointer hover:bg-purple-50/50 dark:hover:bg-purple-950/20 flex flex-col justify-between ${
                      isToday ? "bg-purple-50/40 dark:bg-purple-950/20" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className={`text-xs font-bold ${isToday ? "bg-purple-600 text-white px-1.5 py-0.5 rounded-full" : "text-neutral-700 dark:text-neutral-300"}`}>
                        {day}
                      </span>
                    </div>

                    <div className="mt-1 space-y-1 overflow-y-auto max-h-[60px] no-scrollbar">
                      {dayEvents.map((ev) => (
                        <div
                          key={ev.id}
                          onClick={(e) => {
                            if (ev.is_meeting && ev.meeting_id) {
                              e.stopPropagation();
                              router.push(`/meetings/${ev.meeting_id}`);
                            }
                          }}
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded text-white truncate shadow-2xs flex items-center gap-1 ${
                            ev.color === "red" ? "bg-red-500" :
                            ev.color === "green" ? "bg-emerald-500" :
                            ev.color === "orange" ? "bg-orange-500" :
                            ev.color === "purple" ? "bg-purple-600" : "bg-blue-500"
                          } ${ev.is_meeting ? "cursor-pointer hover:opacity-90 ring-1 ring-white/50" : ""}`}
                          title={ev.is_meeting ? "클릭 시 화상회의실로 이동" : ev.title}
                        >
                          {ev.is_meeting && <Video className="w-3 h-3 shrink-0" />}
                          <span className="truncate">{ev.title}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 w-full max-w-lg rounded-2xl p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-3">
              <h3 className="font-bold text-base text-neutral-900 dark:text-white flex items-center gap-2">
                <Globe className="w-5 h-5 text-purple-600" />
                {editingEventId ? "전사 일정 수정" : "신규 전사 공유 일정 추가"}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200">
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-neutral-500 mb-1">일정 제목 *</label>
                <input
                  type="text"
                  value={newEventTitle}
                  onChange={(e) => setNewEventTitle(e.target.value)}
                  placeholder="예: 2026 하반기 전사 워크숍"
                  className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm font-medium"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-neutral-500 mb-1">시작일 *</label>
                  <input
                    type="date"
                    value={newEventStartDate}
                    onChange={(e) => setNewEventStartDate(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-neutral-500 mb-1">종료일</label>
                  <input
                    type="date"
                    value={newEventEndDate}
                    onChange={(e) => setNewEventEndDate(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-neutral-500 mb-1">상세 내용</label>
                <textarea
                  value={newEventDesc}
                  onChange={(e) => setNewEventDesc(e.target.value)}
                  rows={3}
                  placeholder="전사 임직원에게 공유할 상세 장소 및 안내사항"
                  className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-neutral-500 mb-1">태그 색상</label>
                <div className="flex gap-2">
                  {COLORS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setNewEventColor(c.id)}
                      className={`w-7 h-7 rounded-full ${c.class} transition-transform ${newEventColor === c.id ? "scale-110 ring-2 ring-purple-500 ring-offset-2" : "opacity-70"}`}
                    />
                  ))}
                </div>
              </div>

              {!editingEventId && (
                <div className="pt-1">
                  <label className="flex items-center gap-2 cursor-pointer p-2.5 bg-purple-50/50 dark:bg-purple-950/20 border border-purple-200 dark:border-purple-900/50 rounded-xl">
                    <input
                      type="checkbox"
                      checked={isMeetingRoom}
                      onChange={(e) => setIsMeetingRoom(e.target.checked)}
                      className="w-4 h-4 text-purple-600 rounded focus:ring-purple-500 cursor-pointer"
                    />
                    <Video className="w-4 h-4 text-purple-600 shrink-0" />
                    <span className="text-xs font-bold text-purple-900 dark:text-purple-300">
                      {t('이 일정을 화상회의(채팅룸)로 연결')}
                    </span>
                  </label>
                </div>
              )}

              {/* 기존 등록된 일정 목록 */}
              {selectedDateEvents.length > 0 && (
                <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 space-y-2">
                  <h4 className="text-xs font-bold text-neutral-500">해당 날짜 전사 일정 ({selectedDateEvents.length}건)</h4>
                  <div className="space-y-1.5 max-h-36 overflow-y-auto no-scrollbar">
                    {selectedDateEvents.map((ev) => (
                      <div key={ev.id} className="p-2.5 bg-neutral-50 dark:bg-neutral-800/60 rounded-xl flex items-center justify-between text-xs">
                        <div>
                          <span className="font-bold text-neutral-800 dark:text-neutral-200">{ev.title}</span>
                          <span className="text-[10px] text-neutral-400 ml-2">({ev.created_by})</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button onClick={() => handleEditClick(ev)} className="p-1 text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-950 rounded">
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button onClick={() => handleDeleteEvent(ev.id)} className="p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-950 rounded">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setIsModalOpen(false)} className="px-4 py-2 text-xs font-bold text-neutral-600 border border-neutral-200 dark:border-neutral-800 rounded-xl hover:bg-neutral-100 transition">
                취소
              </button>
              <button onClick={handleSaveEvent} className="px-4 py-2 text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white rounded-xl shadow-sm transition">
                {editingEventId ? "수정 완료" : "전사 일정 등록"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
