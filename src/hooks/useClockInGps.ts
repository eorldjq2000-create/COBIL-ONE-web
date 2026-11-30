import { useState, useEffect, useRef, useCallback } from 'react';
import { v2Fetch } from '@/lib/v2/client';

export interface BranchItem {
  id: string;
  name: string;
  lat?: number;
  lng?: number;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

    v2Fetch<{ profile?: { branches?: Array<{ id: string; name: string; lat?: number; lng?: number }> } }>('/api/v2/me')
      .then((data) => {
        if (!active || !data) return;
        const list = Array.isArray(data.profile?.branches) ? data.profile.branches : [];
        if (list.length > 0) {
          setBranches(
            list.map((b) => ({
              id: b.id,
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
    async (selectedBranchId?: string) => {
      if (!company_code || !userUid) throw new Error('User information missing');
      setLoading(true);
      const currentKey = idempotencyKeyRef.current;

      try {
        await v2Fetch('/api/v2/hr/me/attendance', {
          method: 'POST',
          companyId: company_code,
          branchId: selectedBranchId && UUID_RE.test(selectedBranchId) ? selectedBranchId : null,
          headers: {
            'Idempotency-Key': currentKey,
          },
          body: JSON.stringify({
            event_type: 'CLOCK_IN',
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
