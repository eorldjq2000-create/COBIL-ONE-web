'use client';

import React, { useState, useEffect, useMemo } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { collection, onSnapshot, doc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useApiClient } from '@/lib/apiClient';
import { toast } from 'sonner';
import { ShiftType, SHIFT_TYPES } from './types';
import { ShiftHeader } from './ShiftHeader';
import { ShiftRosterTable } from './ShiftRosterTable';

export type { ShiftType, ShiftDefinition } from './types';
export { SHIFT_TYPES } from './types';

export default function ShiftManagementPage() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const apiFetch = useApiClient();

  const [staffList, setStaffList] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedWeek, setSelectedWeek] = useState(() => {
    const today = new Date();
    const sunday = new Date(today.setDate(today.getDate() - today.getDay()));
    return sunday.toISOString().slice(0, 10);
  });

  // 주차별 날짜 배열 (일~토 7일)
  const weekDates = useMemo(() => {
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

  // 교대근무 스케줄 저장 & 근태(Attendance) 연동 자동 기록 (API-First + 실제 출퇴근 보존)
  const handleSaveSchedule = async () => {
    if (!appUser?.company_code) return;
    if (isSaving) return;
    setIsSaving(true);

    try {
      const res = await apiFetch('/api/production/shifts-sync', {
        method: 'POST',
        body: JSON.stringify({
          selectedWeek,
          scheduleGrid,
        })
      });

      const data = await res.json();
      if (res.ok && data.success) {
        toast.success(data.message || '스케줄이 성공적으로 저장 및 연동되었습니다.');
      } else {
        toast.error(data.error || '스케줄 저장 실패');
      }
    } catch (err) {
      toast.error('스케줄 저장 중 오류가 발생했습니다.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <SubscriptionGuard moduleId="production">
      <div className="min-h-screen bg-gray-50 dark:bg-neutral-950 p-6 space-y-6">
        <ShiftHeader
          selectedWeek={selectedWeek}
          setSelectedWeek={setSelectedWeek}
          onSaveSchedule={handleSaveSchedule}
          isSaving={isSaving}
        />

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
        <ShiftRosterTable
          loading={loading}
          staffList={staffList}
          weekDates={weekDates}
          scheduleGrid={scheduleGrid}
          onCellClick={handleCellClick}
        />
      </div>
    </SubscriptionGuard>
  );
}
