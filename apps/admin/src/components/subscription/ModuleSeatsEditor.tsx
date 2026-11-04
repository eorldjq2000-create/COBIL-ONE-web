"use client";

import React, { useEffect, useState } from "react";
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { SEAT_MODULE_IDS, extraOf, includedOf, tallyUsage, MAX_EXTRA_SEATS, type SeatUsage } from "@/lib/seats/moduleSeats";

const NAMES: Record<string, string> = {
  core: "기본", scm: "SCM·물류", production: "생산", sales: "영업·구매",
  finance: "회계·세무", hr: "인사·급여", approval: "전자결재", qms: "품질(QMS)",
};

type Rec = Record<string, unknown>;

/** 모듈별 포함·추가·사용·정원 표시 + 추가 좌석 입력. 바뀐 모듈만 onChange 로 올린다. */
export default function ModuleSeatsEditor({ companyCode, selected, onChange }: {
  companyCode?: string;
  selected: Record<string, boolean>;
  onChange: (v: Record<string, { extra: number }>) => void;
}) {
  const [company, setCompany] = useState<Rec | undefined>();
  const [pricing, setPricing] = useState<Rec | undefined>();
  const [usage, setUsage] = useState<SeatUsage>({});
  const [extras, setExtras] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!companyCode) return;
    let cancelled = false;
    (async () => {
      try {
        const [c, p, u, inv] = await Promise.all([
          getDoc(doc(db, "Companies", companyCode)),
          getDoc(doc(db, "SystemConfig", "Pricing")),
          getDocs(query(collection(db, "Users"), where("company_code", "==", companyCode))),
          getDocs(query(collection(db, "Companies", companyCode, "StaffInvites"), where("status", "==", "PENDING"))),
        ]);
        if (cancelled) return;
        const data = c.exists() ? (c.data() as Rec) : undefined;
        const subscribed = SEAT_MODULE_IDS.filter((m) => selected[m]);
        setCompany(data);
        setPricing(p.exists() ? (p.data() as Rec) : {});
        setUsage(tallyUsage(u.docs.map((d) => d.data()), inv.docs.map((d) => d.data()), subscribed));
        setExtras(Object.fromEntries(SEAT_MODULE_IDS.map((m) => [m, extraOf(data, m)])));
      } catch (err) {
        console.error("Failed to load seat info:", err);
      }
    })();
    return () => { cancelled = true; };
  }, [companyCode]); // eslint-disable-line react-hooks/exhaustive-deps

  const setExtra = (m: string, raw: string) => {
    const n = Math.min(MAX_EXTRA_SEATS, Math.max(0, parseInt(raw, 10) || 0));
    const next = { ...extras, [m]: n };
    setExtras(next);
    const changed: Record<string, { extra: number }> = {};
    for (const id of SEAT_MODULE_IDS) if (selected[id] && next[id] !== extraOf(company, id)) changed[id] = { extra: next[id] };
    onChange(changed);
  };

  const mods = SEAT_MODULE_IDS.filter((m) => selected[m]);
  if (!companyCode || !company || mods.length === 0) return null;

  return (
    <div>
      <span className="block text-xs font-bold text-gray-500 mb-1.5">모듈별 좌석 (포함 + 추가 = 정원)</span>
      <div className="bg-gray-50 dark:bg-neutral-950 border border-gray-200 dark:border-neutral-800 p-3 rounded-xl space-y-1.5">
        <div className="grid grid-cols-5 gap-2 text-[10px] font-bold text-gray-400">
          <span>모듈</span><span>포함</span><span>추가</span><span>정원</span><span>사용</span>
        </div>
        {mods.map((m) => {
          const included = includedOf(pricing, m);
          const extra = extras[m] ?? 0;
          const limit = included + extra;
          const over = limit < (usage[m] ?? 0);
          return (
            <div key={m} className="grid grid-cols-5 gap-2 items-center text-xs text-gray-800 dark:text-gray-200">
              <span className="font-medium">{NAMES[m]}</span>
              <span>{included}</span>
              <input
                type="number" min="0" max={MAX_EXTRA_SEATS} value={extra}
                onChange={(e) => setExtra(m, e.target.value)}
                aria-label={`${NAMES[m]} 추가 좌석`}
                className="w-14 px-1.5 py-1 border border-gray-300 dark:border-neutral-700 rounded bg-white dark:bg-neutral-900 text-xs font-bold"
              />
              <span className="font-bold">{limit}</span>
              <span className={over ? "font-bold text-rose-600" : ""}>{usage[m] ?? 0}</span>
            </div>
          );
        })}
      </div>
      <p className="text-[10px] text-gray-400 mt-1 pl-1">* 추가 좌석을 줄여 정원이 사용 인원보다 작아지면 저장되지 않습니다.</p>
    </div>
  );
}
