import { useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { collection, getDocs } from 'firebase/firestore';
import { useApiClient } from '@/lib/apiClient';

export function useClockInGps(companyCode?: string, userUid?: string) {
  const [branches, setBranches] = useState<{ id: string; name: string; lat: number; lng: number }[]>([]);
  const [loading, setLoading] = useState(false);
  const apiFetch = useApiClient();

  useEffect(() => {
    if (!companyCode) return;
    getDocs(collection(db, "Companies", companyCode, "Branches"))
      .then(snap => {
        const list = snap.docs.map(d => ({ id: d.id, ...d.data() } as any));
        if (list.length > 0) setBranches(list);
        else setBranches([{ id: 'head', name: '본사 (Main Office)', lat: 37.5665, lng: 126.9780 }]);
      })
      .catch(() => setBranches([{ id: 'head', name: '본사 (Main Office)', lat: 37.5665, lng: 126.9780 }]));
  }, [companyCode]);

  const executeClockIn = async (overrideReason?: string, selectedBranchId?: string) => {
    if (!companyCode || !userUid) throw new Error("User information missing");
    setLoading(true);
    try {
      const res = await apiFetch('/api/hr/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          branch_id: selectedBranchId || null,
          override_reason: overrideReason || null,
        })
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "출근 기록 저장 실패");
      }
    } finally {
      setLoading(false);
    }
  };

  return { branches, loading, executeClockIn };
}
