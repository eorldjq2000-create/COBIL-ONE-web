import { useState, useEffect, useCallback, useMemo } from 'react';
import type { ModuleId } from '@/lib/billing/seatTypes';
import { StaffUser } from '@/hooks/useStaffManagement';
import { toast } from 'sonner';
import { isLocalInstallMode } from '@/lib/local/localMode';

export interface ModuleSeatDetail {
  included: number;
  extra: number;
  capacity: number;
  limit: number;
  assigned: number;
  pending: number;
  used: number;
  remaining: number;
}

export interface SeatStatusResponse {
  state: string;
  joinCap: number;
  headcount: number;
  assignmentStarted: boolean;
  modules: Record<string, ModuleSeatDetail>;
  me?: {
    moduleAccess: ModuleId[];
    usesSeat: boolean;
  };
}

/**
 * Calculates modified assignments compared to initial assignments.
 */
export function calculateDirtyAssignments(
  initialMap: Record<string, ModuleId[]>,
  currentMap: Record<string, ModuleId[]>
): Record<string, ModuleId[]> {
  const dirty: Record<string, ModuleId[]> = {};
  for (const [uid, currentMods] of Object.entries(currentMap)) {
    const initialMods = initialMap[uid] || [];
    const sCurrent = [...currentMods].sort();
    const sInitial = [...initialMods].sort();
    const isDifferent =
      sCurrent.length !== sInitial.length ||
      sCurrent.some((m, idx) => m !== sInitial[idx]);
    if (isDifferent) {
      dirty[uid] = currentMods;
    }
  }
  return dirty;
}

/**
 * Reverts changes back to initial state.
 */
export function revertAssignments(
  initialMap: Record<string, ModuleId[]>
): Record<string, ModuleId[]> {
  const reverted: Record<string, ModuleId[]> = {};
  for (const [uid, mods] of Object.entries(initialMap)) {
    reverted[uid] = [...mods];
  }
  return reverted;
}

export function useStaffModuleSeats(staff: StaffUser[], isMasterUser: boolean) {
  const [seatStatus, setSeatStatus] = useState<SeatStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [assignments, setAssignments] = useState<Record<string, ModuleId[]>>({});
  const [initialAssignments, setInitialAssignments] = useState<Record<string, ModuleId[]>>({});

  const loadSeatStatus = useCallback(async () => {
    if (isLocalInstallMode()) return;
    try {
      setLoading(true);
      const res = await fetch('/api/company/seat-status');
      if (res.ok) {
        const data: SeatStatusResponse = await res.json();
        setSeatStatus(data);
      }
    } catch (err) {
      console.warn('Failed to load seat status in useStaffModuleSeats:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSeatStatus();
  }, [loadSeatStatus]);

  const subscribedModules = useMemo<ModuleId[]>(() => {
    if (!seatStatus?.modules) return [];
    return Object.keys(seatStatus.modules).filter((m) => {
      const info = seatStatus.modules[m];
      return info && (info.capacity > 0 || info.included > 0 || info.used > 0);
    }) as ModuleId[];
  }, [seatStatus]);

  useEffect(() => {
    if (staff.length === 0 || subscribedModules.length === 0) return;

    const initialMap: Record<string, ModuleId[]> = {};
    for (const member of staff) {
      const rawAccess = (member as { moduleAccess?: ModuleId[] }).moduleAccess;
      if (Array.isArray(rawAccess)) {
        initialMap[member.uid] = [...rawAccess];
      } else {
        // 필드 없는 직원은 "전체(기본)" - 체크박스는 모두 체크된 상태
        initialMap[member.uid] = [...subscribedModules];
      }
    }
    setInitialAssignments(initialMap);
    setAssignments(revertAssignments(initialMap));
  }, [staff, subscribedModules]);

  const dirtyAssignments = useMemo(() => {
    return calculateDirtyAssignments(initialAssignments, assignments);
  }, [initialAssignments, assignments]);

  const hasChanges = Object.keys(dirtyAssignments).length > 0;

  const toggleModule = useCallback(
    (uid: string, modId: ModuleId) => {
      if (!isMasterUser) return;
      setAssignments((prev) => {
        const currentMods = prev[uid] || subscribedModules;
        const nextMods = currentMods.includes(modId)
          ? currentMods.filter((m) => m !== modId)
          : [...currentMods, modId];
        return { ...prev, [uid]: nextMods };
      });
    },
    [isMasterUser, subscribedModules]
  );

  const saveAssignments = useCallback(async (): Promise<boolean> => {
    if (!hasChanges || isSaving) return false;
    setIsSaving(true);
    setError(null);

    try {
      const res = await fetch('/api/companies/staff-modules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assignments: dirtyAssignments }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        if (res.status === 409 && data.code === 'MODULE_SEAT_LIMIT') {
          const limit = data.limit ?? 0;
          const used = data.used ?? 0;
          const exceeded = used - limit;
          const msg = `모듈 좌석 한도를 초과했습니다. (${data.module}: ${exceeded}명 초과)`;
          setError(msg);
          toast.error(msg);
          // 409 면 화면 값 원복
          setAssignments(revertAssignments(initialAssignments));
          return false;
        }
        const errMsg = data.error || '모듈 배정 저장에 실패했습니다.';
        setError(errMsg);
        toast.error(errMsg);
        return false;
      }

      setInitialAssignments({ ...assignments });
      toast.success('모듈 이용 좌석 배정이 저장되었습니다.');
      await loadSeatStatus();
      return true;
    } catch (err) {
      console.error('saveAssignments error:', err);
      setError('모듈 배정 저장 중 네트워크 오류가 발생했습니다.');
      toast.error('모듈 배정 저장 중 오류가 발생했습니다.');
      return false;
    } finally {
      setIsSaving(false);
    }
  }, [hasChanges, isSaving, dirtyAssignments, initialAssignments, assignments, loadSeatStatus]);

  return {
    seatStatus,
    subscribedModules,
    assignments,
    dirtyAssignments,
    hasChanges,
    isSaving,
    loading,
    error,
    toggleModule,
    saveAssignments,
    loadSeatStatus,
  };
}
