"use client";

import React, { useEffect, useState } from "react";
import { useLanguage } from "@/contexts/LanguageContext";

type Fetcher = (priceId: string, cursor?: string) => Promise<{ items: Record<string, unknown>[]; nextCursor?: string }>;

interface Period { unit_price?: number; valid_from?: string; valid_to?: string | null }

export default function PriceHistoryList({ priceId, load }: { priceId: string; load: Fetcher }) {
  const { t } = useLanguage();
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [next, setNext] = useState<string | undefined>();

  useEffect(() => {
    let alive = true;
    load(priceId).then(r => { if (alive) { setRows(r.items); setNext(r.nextCursor); } }).catch(() => undefined);
    return () => { alive = false; };
  }, [priceId, load]);

  const more = async () => {
    const r = await load(priceId, next);
    setRows(prev => [...prev, ...r.items]);
    setNext(r.nextCursor);
  };

  return (
    <div className="bg-neutral-50 dark:bg-neutral-800/40 rounded-xl p-3 text-xs space-y-1">
      {rows.length === 0 && <p className="text-neutral-400">{t('변경 이력이 없습니다.')}</p>}
      {rows.map(r => {
        const p = (r.after || r.before || {}) as Period;
        return (
          <p key={String(r.id)} className="flex gap-3">
            <span className="font-mono text-neutral-400">{String(r.at || "").slice(0, 16).replace("T", " ")}</span>
            <span className="font-bold">{String(r.action)}</span>
            <span>{Number(p.unit_price || 0).toLocaleString()} / {p.valid_from} ~ {p.valid_to || t('무기한')}</span>
            <span className="text-neutral-400">{String(r.source)}</span>
          </p>
        );
      })}
      {next && <button type="button" onClick={more} className="text-blue-600 font-semibold">{t('더 보기')}</button>}
    </div>
  );
}
