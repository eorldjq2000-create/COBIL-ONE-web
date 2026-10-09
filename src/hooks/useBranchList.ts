"use client";

import { useState, useEffect } from 'react';
import { apiFetch } from '@/lib/apiClient';

export interface BranchListItem {
  uid: string;
  name: string;
}

export function useBranchList(): { branches: BranchListItem[]; loading: boolean } {
  const [branches, setBranches] = useState<BranchListItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;
    const fetchBranches = async () => {
      try {
        const res = await apiFetch('/api/companies/branches');
        if (!res.ok) {
          if (isMounted) {
            setBranches([]);
            setLoading(false);
          }
          return;
        }
        const data = await res.json();
        const list: BranchListItem[] = Array.isArray(data?.branch_list) ? data.branch_list : [];
        if (isMounted) {
          setBranches([{ uid: 'HQ', name: '본사' }, ...list]);
          setLoading(false);
        }
      } catch {
        if (isMounted) {
          setBranches([]);
          setLoading(false);
        }
      }
    };

    fetchBranches();

    return () => {
      isMounted = false;
    };
  }, []);

  return { branches, loading };
}
