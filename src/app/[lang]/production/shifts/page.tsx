'use client';

import React, { useState, useEffect } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, Clock, Calendar as CalendarIcon, UserCheck, CheckCircle2, AlertCircle, Save, Plus } from "lucide-react";
import Link from "next/link";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { collection, onSnapshot, doc, setDoc, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { toast } from 'sonner';

export type ShiftType = 'DAY' | 'NIGHT' | 'OFF';

export interface ShiftDefinition {
  type: ShiftType;
  name: string;
  checkIn: string; // HH:mm
  checkOut: string; // HH:mm (익일 퇴근인 경우 다음날 06:00 등)
  badgeColor: string;
}

export const SHIFT_TYPES: Record<ShiftType, ShiftDefinition> = {
  DAY: { type: 'DAY', name: '주간 (09:00~18:00)', checkIn: '09:00', checkOut: '18:00', badgeColor: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-400' },
  NIGHT: { type: 'NIGHT', name: '야간 (22:00~06:00)', checkIn: '22:00', checkOut: '06:00', badgeColor: 'bg-purple-100 text-purple-700 dark:bg-purple-950/40 dark:text-purple-400' },
  OFF: { type: 'OFF', name: '휴무 (OFF)', checkIn: '', checkOut: '', badgeColor: 'bg-gray-100 text-gray-600 dark:bg-neutral-800 dark:text-neutral-400' },
};

export default function ShiftManagementPage() {
  const { t } = useLanguage();
  const { appUser } = useAuth();

  const [staffList, setStaffList] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedWeek, setSelectedWeek] = useState(() => {
    const today = new Date();
    const sunday = new Date(today.setDate(today.getDate() - today.getDay()));
    return sunday.toISOString().slice(0, 10);
  });

  // 주차별 날짜 배열 (일~토 7일)
  const weekDates = React.useMemo(() => {
    const start = new Date(selectedWeek);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d.toISOString().slice(0, 10);
    });
  }, [selectedWeek]);

  // 스케줄 그리드 상태: { [staffUid]: { [date]: ShiftType } }
  const [scheduleGrid, setScheduleGrid] = useState<Record<string, Record<string, ShiftType>>>({});
  const [isSaving, setIsSaving] = useState(false);

  // Users 직원 목록 & ShiftSchedules 로스터 구독
  useEffect(() => {
    if (!appUser?.company_code) return;
    const cc = appUser.company_code;

    // 직원 목록 구독
    const unsubStaff = onSnapshot(collection(db, "Users"), (snap) => {
      const filtered = snap.docs
        .map(d => ({ uid: d.id, ...d.data() }))
        .filter((u: any) => u.company_code === cc && u.is_approved !== false);
      setStaffList(filtered);
      setLoading(false);
    });

    // 주차별 스케줄 구독
    const unsubSchedule = onSnapshot(doc(db, "Companies", cc, "ShiftSchedules", selectedWeek), (snap) => {
      if (snap.exists()) {
        setScheduleGrid(snap.data()?.grid || {});
      } else {
        setScheduleGrid({});
      }
    });

    return () => {
      unsubStaff();
      unsubSchedule();
    };
  }, [appUser, selectedWeek]);

  // 셀 클릭하여 주간 -> 야간 -> 휴무 순환 변경
  const handleCellClick = (staffUid: string, dateStr: string) => {
    const current = scheduleGrid[staffUid]?.[dateStr] || 'DAY';
    const next: ShiftType = current === 'DAY' ? 'NIGHT' : current === 'NIGHT' ? 'OFF' : 'DAY';

    setScheduleGrid(prev => ({
      ...prev,
      [staffUid]: {
        ...(prev[staffUid] || {}),
        [dateStr]: next,
      }
    }));
  };

  // 교대근무 스케줄 저장 & 근태(Attendance) 연동 자동 기록 (급여 무결성 보장)
  const handleSaveSchedule = async () => {
    if (!appUser?.company_code) return;
    if (isSaving) return;
    setIsSaving(true);

    try {
      const cc = appUser.company_code;

      // 1. ShiftSchedules 문서에 로스터 저장
      const scheduleRef = doc(db, "Companies", cc, "ShiftSchedules", selectedWeek);
      await setDoc(scheduleRef, {
        week_start: selectedWeek,
        grid: scheduleGrid,
        updated_at: new Date().toISOString(),
        updated_by: appUser.user_name || (appUser as any)?.name || '관리자',
      }, { merge: true });

      // 2. 급여 연동 무결성: 스케줄에 지정된 근무(DAY/NIGHT)를 Attendance 문서로 동기화
      let attendanceSyncCount = 0;
      for (const staff of staffList) {
        const userSchedule = scheduleGrid[staff.uid] || {};
        for (const dateStr of weekDates) {
          const shiftType = userSchedule[dateStr] || 'DAY';
          if (shiftType !== 'OFF') {
            const shiftDef = SHIFT_TYPES[shiftType];
            const attDocId = `${staff.uid}_${dateStr}`;
            const attRef = doc(db, "Companies", cc, "Attendance", attDocId);

            await setDoc(attRef, {
              uid: staff.uid,
              user_name: staff.user_name || staff.name || '직원',
              employee_name: staff.user_name || staff.name || '직원',
              date: dateStr,
              check_in: shiftDef.checkIn,
              check_out: shiftDef.checkOut,
              shift_type: shiftType,
              status: 'PRESENT',
              synced_from_shift: true,
              updated_at: new Date().toISOString(),
            }, { merge: true });
            attendanceSyncCount++;
          }
        }
      }

      toast.success(`교대근무 스케줄이 저장되었으며, ${attendanceSyncCount}건의 근태(Attendance) 기록이 급여 자동 계산 엔진에 연동되었습니다.`);
    } catch (err) {
      toast.error('스케줄 저장 중 오류가 발생했습니다.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <SubscriptionGuard moduleId="production">
      <div className="min-h-screen bg-gray-50 dark:bg-neutral-950 p-6 space-y-6">
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm">
          <div className="flex items-center gap-4">
            <Link href="/production" className="p-2.5 bg-gray-100 dark:bg-neutral-800 hover:bg-gray-200 dark:hover:bg-neutral-700 rounded-xl transition">
              <ArrowLeft className="w-5 h-5 text-gray-700 dark:text-gray-200" />
            </Link>
            <div>
              <h1 className="text-xl font-extrabold text-gray-900 dark:text-white flex items-center gap-2">
                <Clock className="w-6 h-6 text-indigo-600" />
                {t('교대근무 관리 (Shift Schedule & Attendance Sync)')}
              </h1>
              <p className="text-xs text-gray-500 dark:text-neutral-400 mt-0.5">
                {t('주간/야간 로스터 편성 및 실제 근태(Attendance check_in/out) 자동 생성으로 야간/휴일수당 급여 100% 자동 연동')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 bg-gray-100 dark:bg-neutral-800 px-3 py-2 rounded-xl text-xs font-bold">
              <CalendarIcon className="w-4 h-4 text-indigo-600" />
              <span>주 시작일:</span>
              <input
                type="date"
                value={selectedWeek}
                onChange={(e) => setSelectedWeek(e.target.value)}
                className="bg-transparent border-none text-xs font-extrabold text-indigo-600 dark:text-indigo-400 focus:outline-hidden"
              />
            </div>

            <button
              onClick={handleSaveSchedule}
              disabled={isSaving}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow-md shadow-indigo-500/20 flex items-center gap-1.5 transition disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {isSaving ? "저장 중..." : t('스케줄 저장 & 급여 연동')}
            </button>
          </div>
        </header>

        {/* 범례 헤더 */}
        <div className="flex flex-wrap items-center gap-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 p-4 rounded-2xl text-xs font-bold">
          <span className="text-gray-500">{t('근무 종류 범례:')}</span>
          <span className={`px-2.5 py-1 rounded-lg ${SHIFT_TYPES.DAY.badgeColor}`}>
            ☀️ {SHIFT_TYPES.DAY.name}
          </span>
          <span className={`px-2.5 py-1 rounded-lg ${SHIFT_TYPES.NIGHT.badgeColor}`}>
            🌙 {SHIFT_TYPES.NIGHT.name}
          </span>
          <span className={`px-2.5 py-1 rounded-lg ${SHIFT_TYPES.OFF.badgeColor}`}>
            ☕ {SHIFT_TYPES.OFF.name}
          </span>
          <span className="text-gray-400 text-[11px] ml-auto">
            * 그리드 셀을 클릭하면 근무 타임이 순환 변경됩니다.
          </span>
        </div>

        {/* 주간 로스터 그리드 표 */}
        <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm overflow-hidden">
          <h2 className="font-extrabold text-base text-gray-900 dark:text-white mb-4 flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-indigo-600" />
            {t('주간 교대근무 편성표')} ({weekDates[0]} ~ {weekDates[6]})
          </h2>

          {loading ? (
            <div className="p-8 text-center text-gray-400 text-xs font-bold">{t('직원 및 스케줄 로딩 중...')}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-center text-xs">
                <thead className="bg-gray-50 dark:bg-neutral-800 text-gray-500 dark:text-neutral-400 font-bold">
                  <tr>
                    <th className="p-3 text-left rounded-l-xl">{t('직원명 / 직급')}</th>
                    {weekDates.map((d, idx) => {
                      const dayName = ['일', '월', '화', '수', '목', '금', '토'][new Date(d).getDay()];
                      const isSun = dayName === '일';
                      const isSat = dayName === '토';
                      return (
                        <th key={d} className={`p-3 min-w-[100px] ${isSun ? 'text-rose-500' : isSat ? 'text-blue-500' : ''}`}>
                          {d.slice(5)} ({dayName})
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-neutral-800 font-medium">
                  {staffList.map(staff => (
                    <tr key={staff.uid} className="hover:bg-gray-50/50 dark:hover:bg-neutral-800/30 transition">
                      <td className="p-3 text-left font-bold text-gray-900 dark:text-white">
                        {staff.user_name || staff.name || '직원'}
                        <span className="text-[10px] text-gray-400 block font-normal">{staff.rank || '사원'} · {staff.branch || '본사'}</span>
                      </td>
                      {weekDates.map(d => {
                        const shiftType = scheduleGrid[staff.uid]?.[d] || 'DAY';
                        const shiftDef = SHIFT_TYPES[shiftType];
                        return (
                          <td key={d} className="p-2">
                            <button
                              onClick={() => handleCellClick(staff.uid, d)}
                              className={`w-full py-2.5 px-2 rounded-xl text-xs font-extrabold transition-all shadow-xs hover:scale-105 active:scale-95 ${shiftDef.badgeColor}`}
                            >
                              {shiftType === 'DAY' ? '주간' : shiftType === 'NIGHT' ? '야간' : '휴무'}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                  {staffList.length === 0 && (
                    <tr>
                      <td colSpan={8} className="p-8 text-center text-gray-400 font-bold">
                        등록된 직원이 없습니다.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </SubscriptionGuard>
  );
}
