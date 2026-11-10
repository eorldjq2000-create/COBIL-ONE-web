import { useState, useEffect, useRef, useCallback } from 'react';
import { v2Fetch } from '@/lib/v2/client';
import { toKstWorkDateString } from '@/lib/kst';

export interface BranchItem {
  id: string;
  name: string;
  lat?: number;
  lng?: number;
}

const DEFAULT_BRANCH: BranchItem = {
  id: 'head',
  name: '본사 (Main Office)',
  lat: 37.5665,
  lng: 126.9780,
};

export function useClockInGps(company_code?: string, userUid?: string) {
  const [branches, setBranches] = useState<BranchItem[]>([DEFAULT_BRANCH]);
  const [loading, setLoading] = useState(false);
  const idempotencyKeyRef = useRef<string>(crypto.randomUUID());

  useEffect(() => {
    if (!company_code) return;
    let active = true;

    fetch('/api/companies/branches')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        const list = Array.isArray(data.branches) ? data.branches : [];
        if (list.length > 0) {
          setBranches(
            list.map((b: any) => ({
              id: b.id || b.name,
              name: b.name || b.id,
              lat: b.lat ?? DEFAULT_BRANCH.lat,
              lng: b.lng ?? DEFAULT_BRANCH.lng,
            }))
          );
        }
      })
      .catch(() => {
        // 기본 fallback 유지
      });

    return () => {
      active = false;
    };
  }, [company_code]);

  const executeClockIn = useCallback(
    async (overrideReason?: string, selectedBranchId?: string) => {
      if (!company_code || !userUid) throw new Error('User information missing');
      setLoading(true);
      const todayStr = toKstWorkDateString();
      const currentKey = idempotencyKeyRef.current;

      try {
        await v2Fetch('/api/v2/engines/attendance/run', {
          method: 'POST',
          companyId: company_code,
          branchId: selectedBranchId || null,
          headers: {
            'Idempotency-Key': currentKey,
          },
          body: JSON.stringify({
            starts_on: todayStr,
            ends_on: todayStr,
            override_reason: overrideReason || null,
          }),
        });
        // 성공 시 다음 요청을 위해 새로운 멱등키 발급
        idempotencyKeyRef.current = crypto.randomUUID();
      } finally {
        setLoading(false);
      }
    },
    [company_code, userUid]
  );

  return { branches, loading, executeClockIn };
}
