"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { auth } from "@/lib/firebase";

interface ImpactCompany {
  code: string;
  name: string;
  modules: { module: string; limit: number; used: number }[];
}

/** 저장 전 영향 미리보기. 저장은 막지 않고, 건수를 부모에 알려 확인(confirm)을 받게 한다. */
export default function SeatImpactNotice({ included, onCount }: {
  included: Record<string, number>;
  onCount: (n: number) => void;
}) {
  const [companies, setCompanies] = useState<ImpactCompany[]>([]);
  const query = Object.entries(included)
    .map(([key, n]) => `seatIncluded_${key.toLowerCase()}=${n}`)
    .join("&");

  useEffect(() => {
    if (!query) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const token = await auth.currentUser?.getIdToken();
        const res = await fetch(`/api/admin/pricing/seat-impact?${query}`, {
          headers: { Authorization: `Bearer ${token || ""}` },
        });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        const list: ImpactCompany[] = Array.isArray(data.companies) ? data.companies : [];
        setCompanies(list);
        onCount(list.length);
      } catch (err) {
        console.error("Failed to load seat impact:", err);
      }
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint 없음 — onCount 는 부모 setState 라 안정적
  }, [query]); // eslint-disable-line react-hooks/exhaustive-deps

  if (companies.length === 0) return null;

  return (
    <div className={
      "p-3 bg-rose-50 dark:bg-rose-950/20 border border-rose-200 " +
      "dark:border-rose-800/60 rounded-xl text-xs text-rose-800 dark:text-rose-300 space-y-1"
    }>
      <div className="flex items-center gap-2 font-bold">
        <AlertTriangle className="w-4 h-4 flex-shrink-0" />
        <span>정원이 사용 인원보다 작아지는 회사 {companies.length}곳</span>
      </div>
      <ul className="pl-6 list-disc max-h-32 overflow-y-auto">
        {companies.map((c) => (
          <li key={c.code}>
            {c.name} ({c.code}) — {c.modules.map((m) => `${m.module} 정원 ${m.limit} / 사용 ${m.used}`).join(", ")}
          </li>
        ))}
      </ul>
      <p>저장은 가능하지만, 해당 회사는 새 인원을 배정할 수 없게 됩니다.</p>
    </div>
  );
}
