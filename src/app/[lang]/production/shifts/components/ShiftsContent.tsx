'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useV2List } from '@/hooks/v2/useV2List';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import { toast } from 'sonner';
import { ShiftType, SHIFT_TYPES } from '../types';
import { ShiftHeader } from '../ShiftHeader';
import { ShiftRosterTable } from '../ShiftRosterTable';

interface EmployeeRow { id: string; name: string; employee_no?: string; status?: string }
interface ShiftPatternRow { id: string; code: string; name: string }
interface ShiftAssignmentRow {
  id: string; employee_id: string; shift_pattern_id: string; work_date: string; notes?: string | null;
}

export default function ShiftsContent() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const context = useMemo(() => ({ companyId: appUser?.company_code ?? undefined }), [appUser?.company_code]);

  const { data: employeesData, loading: empLoading, refetch: refetchEmployees } =
    useV2List<EmployeeRow>('employees', { limit: 200 }, context);
  const { data: patternsData, refetch: refetchPatterns } =
    useV2List<ShiftPatternRow>('shift-patterns', { limit: 50 }, context);
  const { data: assignmentsData, loading: assignLoading, refetch: refetchAssignments } =
    useV2List<ShiftAssignmentRow>('shift-assignments', { limit: 500 }, context);

  const { mutate: createAssignment } = useV2Mutation('shift-assignments', context);

  const refetchAll = useCallback(() => {
    refetchEmployees();
    refetchPatterns();
    refetchAssignments();
  }, [refetchEmployees, refetchPatterns, refetchAssignments]);

  useV2Realtime(appUser?.company_code, ['employee', 'shift_assignment'], refetchAll);

  const [selectedWeek, setSelectedWeek] = useState(() => {
    const today = new Date();
    const sunday = new Date(today.setDate(today.getDate() - today.getDay()));
    return sunday.toISOString().slice(0, 10);
  });

  const weekDates = useMemo(() => {
    const start = new Date(selectedWeek);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d.toISOString().slice(0, 10);
    });
  }, [selectedWeek]);

  const staffList = useMemo(() => (employeesData || []).map((emp) => ({
    uid: emp.id, name: emp.name, user_name: emp.name, rank: emp.employee_no || '사원', branch: '본사',
  })), [employeesData]);

  const [scheduleGrid, setScheduleGrid] = useState<Record<string, Record<string, ShiftType>>>({});
  const [isSaving, setIsSaving] = useState(false);

  const patternIdToType = useMemo(() => {
    const map = new Map<string, ShiftType>();
    (patternsData || []).forEach((p) => {
      const code = (p.code || '').toUpperCase();
      map.set(p.id, code.includes('NIGHT') ? 'NIGHT' : code.includes('OFF') ? 'OFF' : 'DAY');
    });
    return map;
  }, [patternsData]);

  useEffect(() => {
    if (!assignmentsData) return;
    const grid: Record<string, Record<string, ShiftType>> = {};
    for (const a of assignmentsData) {
      if (!grid[a.employee_id]) grid[a.employee_id] = {};
      grid[a.employee_id][a.work_date] = patternIdToType.get(a.shift_pattern_id) || 'DAY';
    }
    setScheduleGrid((prev) => ({ ...grid, ...prev }));
  }, [assignmentsData, patternIdToType]);

  const handleCellClick = (staffUid: string, dateStr: string) => {
    const current = scheduleGrid[staffUid]?.[dateStr] || 'DAY';
    const next: ShiftType = current === 'DAY' ? 'NIGHT' : current === 'NIGHT' ? 'OFF' : 'DAY';
    setScheduleGrid((prev) => ({
      ...prev, [staffUid]: { ...(prev[staffUid] || {}), [dateStr]: next },
    }));
  };

  const handleSaveSchedule = async () => {
    if (!appUser?.company_code || isSaving) return;
    setIsSaving(true);
    try {
      const defaultPatternId = patternsData?.[0]?.id || '00000000-0000-0000-0000-000000000001';
      const typeToPatternId = new Map<ShiftType, string>();
      (patternsData || []).forEach((p) => {
        const code = (p.code || '').toUpperCase();
        typeToPatternId.set(code.includes('NIGHT') ? 'NIGHT' : code.includes('OFF') ? 'OFF' : 'DAY', p.id);
      });

      const saves: Promise<unknown>[] = [];
      for (const [staffUid, days] of Object.entries(scheduleGrid)) {
        for (const [dateStr, shiftType] of Object.entries(days)) {
          saves.push(createAssignment({
            employee_id: staffUid,
            shift_pattern_id: typeToPatternId.get(shiftType) || defaultPatternId,
            work_date: dateStr,
            notes: `${shiftType} 근무`,
          }));
        }
      }
      await Promise.all(saves);
      await refetchAssignments();
      toast.success(t('스케줄이 성공적으로 저장되었습니다.'));
    } catch {
      toast.error(t('스케줄 저장 중 오류가 발생했습니다.'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-neutral-950 p-6 space-y-6">
      <ShiftHeader
        selectedWeek={selectedWeek}
        setSelectedWeek={setSelectedWeek}
        onSaveSchedule={handleSaveSchedule}
        isSaving={isSaving}
      />
      <div className="flex flex-wrap items-center gap-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 p-4 rounded-2xl text-xs font-bold">
        <span className="text-gray-500">{t('근무 종류 범례:')}</span>
        <span className={`px-2.5 py-1 rounded-lg ${SHIFT_TYPES.DAY.badgeColor}`}>☀️ {SHIFT_TYPES.DAY.name}</span>
        <span className={`px-2.5 py-1 rounded-lg ${SHIFT_TYPES.NIGHT.badgeColor}`}>🌙 {SHIFT_TYPES.NIGHT.name}</span>
        <span className={`px-2.5 py-1 rounded-lg ${SHIFT_TYPES.OFF.badgeColor}`}>☕ {SHIFT_TYPES.OFF.name}</span>
        <span className="text-gray-400 text-[11px] ml-auto">{t('* 그리드 셀을 클릭하면 근무 타임이 순환 변경됩니다.')}</span>
      </div>
      <ShiftRosterTable
        loading={empLoading || assignLoading}
        staffList={staffList}
        weekDates={weekDates}
        scheduleGrid={scheduleGrid}
        onCellClick={handleCellClick}
      />
    </div>
  );
}
