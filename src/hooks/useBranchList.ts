"use client";

import { useState, useEffect } from "react";
import { apiFetch } from "@/lib/apiClient";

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
        const res = await apiFetch("/api/v2/auth/me");
        if (!res.ok) {
          if (isMounted) {
            setBranches([{ uid: "HQ", name: "본사" }]);
            setLoading(false);
          }
          return;
        }

        const data = await res.json();
        const profileBranches = Array.isArray(data?.profile?.branches)
          ? data.profile.branches
          : [];

        const mapped: BranchListItem[] = profileBranches.map((b: any) => ({
          uid: b.id,
          name: b.name,
        }));

        if (isMounted) {
          setBranches([{ uid: "HQ", name: "본사" }, ...mapped]);
          setLoading(false);
        }
      } catch {
        if (isMounted) {
          setBranches([{ uid: "HQ", name: "본사" }]);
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
