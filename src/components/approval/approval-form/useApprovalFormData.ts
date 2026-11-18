import { useEffect, useState, useCallback } from 'react';
import { RankWeight, type RankType } from '@/constants/rankWeight';
import { v2AuthFetch } from '@/lib/v2/authFetch';

export interface ParallelFormStep {
  mode: 'ALL' | 'ANY';
  uids: string[];
}

export type ApprovalFormStepItem = string | ParallelFormStep;

type LineBridgeListener = (updater: (prev: ApprovalFormStepItem[]) => ApprovalFormStepItem[]) => void;
let globalLineSetter: LineBridgeListener | null = null;

export const approvalLineBridge = {
  setLine: (updater: (prev: ApprovalFormStepItem[]) => ApprovalFormStepItem[]) => {
    if (globalLineSetter) globalLineSetter(updater);
  },
  register: (setter: LineBridgeListener) => {
    globalLineSetter = setter;
    return () => {
      globalLineSetter = null;
    };
  },
};

export function useApprovalFormData(isOpen: boolean, appUser: Record<string, unknown> | null) {
  const [availableStaff, setAvailableStaff] = useState<Record<string, unknown>[]>([]);
  const [selectedApproverIds, setSelectedApproverIds] = useState<ApprovalFormStepItem[]>([]);
  const [idempotencyKey, setIdempotencyKey] = useState<string>('');

  useEffect(() => {
    return approvalLineBridge.register(setSelectedApproverIds);
  }, []);

  useEffect(() => {
    const compCode = (appUser?.company_code || appUser?.company_id) as string | undefined;
    if (!isOpen || !compCode) return;
    setIdempotencyKey(crypto.randomUUID());

    const fetchStaff = async () => {
      try {
        const res = await v2AuthFetch('/api/v2/r/employees', {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
            'x-company-id': compCode,
          },
        });
        if (!res.ok) {
          console.error('Staff fetch error', res.statusText);
          return;
        }
        const data = await res.json().catch(() => ({}));
        const rawStaff: Record<string, unknown>[] = Array.isArray(data)
          ? data
          : Array.isArray(data.rows)
          ? data.rows
          : Array.isArray(data.items)
          ? data.items
          : [];

        const staff: Record<string, unknown>[] = rawStaff
          .map((d): Record<string, unknown> => ({
            id: d.id || d.member_id || d.employee_no,
            user_name: d.name || d.user_name || '이름 없음',
            name: d.name || d.user_name || '이름 없음',
            rank: d.rank || '사원',
            branch: d.branch || appUser?.branch || '',
            role: d.role || 'member',
            ...d,
          }))
          .filter((s: Record<string, unknown>) => {
            if (s.id === appUser?.uid) return false;
            const sRank = (s.rank as RankType) || '사원';
            const uRank = (appUser?.rank as RankType) || '사원';
            const isHQAdmin = (RankWeight[sRank] ?? 10) >= 50 || s.role === 'master';
            const isSameBranchHigherRank =
              s.branch === appUser?.branch &&
              (RankWeight[sRank] ?? 10) >= (RankWeight[uRank] ?? 10);
            return isHQAdmin || isSameBranchHigherRank;
          });
        setAvailableStaff(staff);

        const defaults = staff.filter(
          (s) => s.branch === appUser?.branch && ['대리', '과장', '부장'].includes(String(s.rank))
        );
        const defaultIds = defaults.map((s) => String(s.id));
        defaultIds.sort((a, b) => {
          const staffA = staff.find((s) => s.id === a);
          const staffB = staff.find((s) => s.id === b);
          const rankA = (staffA?.rank as RankType) || '사원';
          const rankB = (staffB?.rank as RankType) || '사원';
          return (RankWeight[rankA] ?? 10) - (RankWeight[rankB] ?? 10);
        });
        setSelectedApproverIds(defaultIds);
      } catch (err) {
        console.error('Staff fetch error', err);
      }
    };
    fetchStaff();
  }, [appUser, isOpen]);

  const handleApproverSelect = useCallback(
    (uid: string) => {
      if (!uid) return;
      setSelectedApproverIds((prev) => {
        const existingUids = prev.flatMap((s) => (typeof s === 'string' ? [s] : s.uids));
        if (existingUids.includes(uid)) return prev;

        const hasParallel = prev.some((s) => typeof s !== 'string');
        if (hasParallel) {
          return [...prev, uid];
        }

        const newIds = [...prev, uid];
        newIds.sort((a, b) => {
          const staffA = availableStaff.find((s) => s.id === a);
          const staffB = availableStaff.find((s) => s.id === b);
          const rankA = (staffA?.rank as RankType) || '사원';
          const rankB = (staffB?.rank as RankType) || '사원';
          return (RankWeight[rankA] ?? 10) - (RankWeight[rankB] ?? 10);
        });
        return newIds;
      });
    },
    [availableStaff]
  );

  const handleRemoveApprover = useCallback((uid: string) => {
    setSelectedApproverIds((prev) => {
      const next: ApprovalFormStepItem[] = [];
      for (const step of prev) {
        if (typeof step === 'string') {
          if (step !== uid) next.push(step);
        } else {
          const rem = step.uids.filter((u) => u !== uid);
          if (rem.length > 1) {
            next.push({ ...step, uids: rem });
          } else if (rem.length === 1) {
            next.push(rem[0]);
          }
        }
      }
      return next;
    });
  }, []);

  return {
    availableStaff,
    selectedApproverIds,
    setSelectedApproverIds,
    handleApproverSelect,
    handleRemoveApprover,
    idempotencyKey,
    refreshIdempotencyKey: () => setIdempotencyKey(crypto.randomUUID()),
  };
}
