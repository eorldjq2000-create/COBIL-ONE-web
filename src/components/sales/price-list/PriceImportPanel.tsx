"use client";

import React, { useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";
import { useApiClient } from "@/lib/apiClient";

interface PreviewRow { row: number; status: string; code?: string; message?: string; price_id?: string; base_rev?: number }
interface Failed { row: number; code: string; message: string }

// 미리보기 → 확정. 확정 때 미리보기의 base_rev 를 같이 보내 그 사이 바뀐 묶음은 서버가 거부한다(Review #17).
export default function PriceImportPanel({ onImported }: { onImported: () => void }) {
  const { t } = useLanguage();
  const apiFetch = useApiClient();
  const [file, setFile] = useState<File | null>(null);
  const [allowFree, setAllowFree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ results: PreviewRow[]; summary: Record<string, number>; freeCount: number } | null>(null);
  const [failed, setFailed] = useState<Failed[]>([]);

  const run = async (mode: "preview" | "commit") => {
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    fd.append("mode", mode);
    fd.append("allowFree", String(allowFree));
    if (mode === "commit" && preview) {
      const revs: Record<string, number> = {};
      preview.results.forEach(r => { if (r.price_id && r.base_rev !== undefined) revs[r.price_id] = r.base_rev; });
      fd.append("base_revs", JSON.stringify(revs));
    }
    setBusy(true);
    try {
      const res = await apiFetch("/api/sales/price-list/import", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(data.error || t('엑셀 처리에 실패했습니다.')); return; }
      if (mode === "preview") { setPreview(data); setFailed([]); return; }
      setFailed(data.failed || []);
      toast.success(`${t('반영')} ${data.applied} / ${t('변동 없음')} ${data.unchanged} / ${t('실패')} ${(data.failed || []).length}`);
      setPreview(null);
      onImported();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 space-y-3">
      <p className="text-xs text-neutral-500">{t('양식 열: 거래처ID · 거래처명 · 품목코드 · 품목명 · 단가 · 시작일 · 종료일 · 비고')}</p>
      <div className="flex flex-wrap items-center gap-3">
        <input type="file" accept=".xlsx,.xls" disabled={busy} onChange={e => { setFile(e.target.files?.[0] || null); setPreview(null); }} />
        <label className="flex items-center gap-1 text-xs text-neutral-500">
          <input type="checkbox" checked={allowFree} onChange={e => setAllowFree(e.target.checked)} />
          {t('마스터에 없는 품목코드를 자체 품목으로 등록')}
        </label>
        <button type="button" disabled={!file || busy} onClick={() => run("preview")}
          className="px-4 py-2 bg-neutral-100 dark:bg-neutral-800 rounded-xl text-sm font-bold">
          {t('미리보기')}
        </button>
        <button type="button" disabled={!preview || busy} onClick={() => run("commit")}
          className="px-4 py-2 bg-blue-600 text-white rounded-xl text-sm font-bold disabled:opacity-50">
          {t('확정')}
        </button>
      </div>
      {preview && (
        <div className="text-sm">
          <p className="font-semibold">
            {t('신규')} {preview.summary.new} · {t('수정')} {preview.summary.update} · {t('변동 없음')} {preview.summary.unchanged} · {t('오류')} {preview.summary.error}
          </p>
          {preview.freeCount > 0 && <p className="text-amber-600 text-xs">{t('자체 품목은 재고와 연동되지 않습니다.')} ({preview.freeCount})</p>}
          <ul className="max-h-40 overflow-auto text-xs text-red-500">
            {preview.results.filter(r => r.status === "error").map(r => <li key={r.row}>{r.row}: {r.code} {r.message}</li>)}
          </ul>
        </div>
      )}
      {failed.length > 0 && (
        <ul className="max-h-40 overflow-auto text-xs text-red-500">{failed.map(f => <li key={`${f.row}-${f.code}`}>{f.row}: {f.code} {f.message}</li>)}</ul>
      )}
    </div>
  );
}
