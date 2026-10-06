"use client";

import React, { useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";
import { calculateDiscountedPrice, generateDiscountNote } from "@/lib/sales/clientPrice";
import { toKstDateString } from "@/lib/kst";
import type { ClientPriceRow, PricePeriodRow, SavePriceBody } from "@/hooks/sales/useClientPriceList";

export interface PriceFormTarget { row: ClientPriceRow | null; period: PricePeriodRow | null }
type SaveFn = (body: SavePriceBody) => Promise<{ ok: boolean; code?: string; error?: string }>;
interface Props { clientId: string; rows: ClientPriceRow[]; target: PriceFormTarget; save: SaveFn; onDone: () => void }

const inputCls = "w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm disabled:opacity-50";

export default function PriceForm({ clientId, rows, target, save, onDone }: Props) {
  const { t } = useLanguage();
  const { row, period } = target;
  const started = Boolean(period && period.valid_from <= toKstDateString());
  const [code, setCode] = useState(row ? row.item_key.slice(2) : "");
  const [free, setFree] = useState(row ? row.item_key.startsWith("F:") : false);
  const [name, setName] = useState(row?.item_name || "");
  const [price, setPrice] = useState(period ? String(period.unit_price) : "");
  const [basePrice, setBasePrice] = useState("");
  const [pct, setPct] = useState("");
  const [from, setFrom] = useState(period?.valid_from || "");
  const [to, setTo] = useState(period?.valid_to || "");
  const [note, setNote] = useState(period?.note || "");
  const [busy, setBusy] = useState(false);

  const applyDiscount = () => {
    const b = Number(basePrice);
    const p = Number(pct);
    const v = calculateDiscountedPrice(b, p);
    if (v > 0) {
      setPrice(String(v));
      if (!note.trim()) {
        setNote(generateDiscountNote(b, p, v));
      }
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const key = free ? `F:${code.trim().toUpperCase()}` : `M:${code.trim()}`;
    const existing = row || rows.find(r => r.item_key === key) || null;
    setBusy(true);
    const res = await save({
      client_id: clientId, ...(free ? { price_key: code.trim() } : { item_id: code.trim() }), item_name: name || undefined,
      unit_price: Number(price), valid_from: from || undefined, valid_to: to || null, note: note || undefined,
      expected_rev: existing?.rev ?? 0, ...(period ? { period_version: period.version } : {}),
    });
    setBusy(false);
    if (res.ok) { toast.success(t('단가가 저장되었습니다.')); onDone(); return; }
    toast.error(res.error || t('단가 저장에 실패했습니다.'));
  };

  return (
    <form onSubmit={submit} className="border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 grid grid-cols-1 md:grid-cols-3 gap-3">
      <div>
        <label className="block text-xs font-semibold text-neutral-500 mb-1">{t('품목코드')}</label>
        <input required disabled={Boolean(row) || busy} value={code} onChange={e => setCode(e.target.value)} className={inputCls} />
        <label className="flex items-center gap-1 mt-1 text-xs text-neutral-500">
          <input type="checkbox" disabled={Boolean(row) || busy} checked={free} onChange={e => setFree(e.target.checked)} />
          {t('자체 품목코드(재고 비연동)')}
        </label>
      </div>
      <div>
        <label className="block text-xs font-semibold text-neutral-500 mb-1">{t('품목명')}</label>
        <input value={name} disabled={busy} onChange={e => setName(e.target.value)} className={inputCls} />
      </div>
      <div>
        <label className="block text-xs font-semibold text-neutral-500 mb-1">{t('단가(원)')}</label>
        <input type="number" required min={1} disabled={started || busy} value={price} onChange={e => setPrice(e.target.value)} className={inputCls} />
        {!started && (
          <div className="flex gap-1 mt-1 text-xs items-center">
            <input type="number" placeholder={t('기준가')} value={basePrice} onChange={e => setBasePrice(e.target.value)} className={inputCls} />
            <input type="number" placeholder="%" value={pct} onChange={e => setPct(e.target.value)} className={inputCls} />
            <button type="button" onClick={applyDiscount} className="px-2 py-2 bg-neutral-100 dark:bg-neutral-800 rounded-lg whitespace-nowrap">
              {t('할인 환산')}
            </button>
          </div>
        )}
        <p className="mt-1 text-[11px] text-neutral-400">
          {t('사후 리베이트·장려금은 단가표가 아니라 별도 정산으로 처리하세요')}
        </p>
      </div>
      <div>
        <label className="block text-xs font-semibold text-neutral-500 mb-1">{t('시작일')}</label>
        <input type="date" disabled={started || busy} value={from} onChange={e => setFrom(e.target.value)} className={inputCls} />
      </div>
      <div>
        <label className="block text-xs font-semibold text-neutral-500 mb-1">{t('종료일(비우면 무기한)')}</label>
        <input type="date" disabled={busy} value={to} onChange={e => setTo(e.target.value)} className={inputCls} />
      </div>
      <div>
        <label className="block text-xs font-semibold text-neutral-500 mb-1">{t('비고')}</label>
        <input value={note} maxLength={200} disabled={busy} onChange={e => setNote(e.target.value)} className={inputCls} />
      </div>
      {started && <p className="md:col-span-3 text-xs text-amber-600">{t('이미 시작된 기간은 종료일과 비고만 수정할 수 있습니다.')}</p>}
      <div className="md:col-span-3 flex justify-end gap-2">
        <button type="button" onClick={onDone} className="px-4 py-2 bg-neutral-100 dark:bg-neutral-800 rounded-xl text-sm font-bold">{t('취소')}</button>
        <button type="submit" disabled={busy} className="px-5 py-2 bg-blue-600 text-white rounded-xl text-sm font-bold disabled:opacity-50">{t('저장')}</button>
      </div>
    </form>
  );
}
