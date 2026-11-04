"use client";

import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import { useConfirm } from "@/components/common/confirm/useConfirm";
import { Download, Plus, Search } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useLanguage } from "@/contexts/LanguageContext";
import { useClientPriceList, useClientSearch } from "@/hooks/sales/useClientPriceList";
import PriceForm, { type PriceFormTarget } from "./PriceForm";
import PriceImportPanel from "./PriceImportPanel";
import PriceHistoryList from "./PriceHistoryList";
import { exportPriceListExcel } from "./exportPriceListExcel";
import { periodRowActions, type PeriodActionInput } from "./priceListRow.logic";

interface ClientOption { id: string; client_name: string }

export default function PriceListFrame({ canWrite }: { canWrite: boolean }) {
  const { t, formatCurrency } = useLanguage();
  const confirm = useConfirm();
  const lang = (useParams()?.lang as string) || "ko";
  const searchClients = useClientSearch();
  const [q, setQ] = useState("");
  const [options, setOptions] = useState<ClientOption[]>([]);
  const [cursor, setCursor] = useState<string | undefined>();
  const [client, setClient] = useState<ClientOption | null>(null);
  const { items, loading, reload, save, remove, history } = useClientPriceList(client?.id || "");
  const [form, setForm] = useState<PriceFormTarget | null>(null);
  const [openHistory, setOpenHistory] = useState("");
  const [showImport, setShowImport] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      searchClients(q).then(r => { setOptions(r.clients); setCursor(r.nextCursor); }).catch(() => setOptions([]));
    }, 300);
    return () => clearTimeout(timer);
  }, [q, searchClients]);

  const loadMoreClients = async () => {
    const r = await searchClients(q, cursor);
    setOptions(prev => [...prev, ...r.clients]);
    setCursor(r.nextCursor);
  };

  const onDelete = async (priceId: string, version: number, rev: number) => {
    if (!(await confirm({ message: t('이 단가 기간을 삭제할까요? (아직 시작되지 않은 기간만 삭제됩니다)') }))) return;
    const res = await remove(priceId, version, rev);
    if (!res.ok) toast.error(res.error || t('삭제에 실패했습니다.'));
  };

  return (
    <div className="h-full overflow-auto p-4 md:p-8 space-y-4">
      <h2 className="text-xl font-bold text-neutral-800 dark:text-white">{t('거래처별 단가표')}</h2>
      <div className="flex flex-wrap gap-2 items-center">
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-3 text-neutral-400" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder={t('거래처 검색')}
            className="pl-9 p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm" />
        </div>
        <select value={client?.id || ""} onChange={e => setClient(options.find(o => o.id === e.target.value) || null)}
          className="p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm">
          <option value="">{t('거래처 선택')}</option>
          {options.map(o => <option key={o.id} value={o.id}>{o.client_name}</option>)}
        </select>
        {cursor && <button type="button" onClick={loadMoreClients} className="text-xs text-blue-600 font-semibold">{t('거래처 더 보기')}</button>}
        {client && (
          <button type="button" onClick={() => exportPriceListExcel(client.client_name, client.id, items)}
            className="px-3 py-2 bg-neutral-100 dark:bg-neutral-800 rounded-xl text-sm font-bold flex items-center gap-1">
            <Download className="w-4 h-4" />{t('엑셀 내보내기')}
          </button>
        )}
        {canWrite && (
          <button type="button" onClick={() => setShowImport(v => !v)}
            className="px-3 py-2 bg-neutral-100 dark:bg-neutral-800 rounded-xl text-sm font-bold">{t('엑셀 가져오기')}</button>
        )}
        {canWrite && client && (
          <button type="button" onClick={() => setForm({ row: null, period: null })}
            className="px-3 py-2 bg-blue-600 text-white rounded-xl text-sm font-bold flex items-center gap-1">
            <Plus className="w-4 h-4" />{t('단가 등록')}
          </button>
        )}
      </div>
      {showImport && canWrite && <PriceImportPanel onImported={reload} />}
      {form && client && (
        <PriceForm
          key={`${form.row?.priceId}-${form.period?.version}`} clientId={client.id} rows={items} target={form}
          save={save} onDone={() => setForm(null)}
        />
      )}
      {loading && <p className="text-sm text-neutral-400">{t('불러오는 중...')}</p>}
      {client && !loading && items.length === 0 && <p className="text-sm text-neutral-400">{t('등록된 단가가 없습니다.')}</p>}
      <div className="space-y-3">
        {items.map(row => (
          <div key={row.priceId} className="border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 space-y-2">
            <div className="flex justify-between items-center">
              <div>
                <p className="font-bold text-sm">{row.item_name}</p>
                <p className="text-xs text-neutral-400">{row.item_key}{row.item_key.startsWith("F:") ? ` · ${t('재고 비연동 품목')}` : ""}</p>
              </div>
              <div className="flex gap-2 text-xs">
                <span className="font-mono font-bold text-blue-600">{row.current ? formatCurrency(row.current.unit_price) : t('현재 적용 단가 없음')}</span>
                <button type="button" onClick={() => setOpenHistory(openHistory === row.priceId ? "" : row.priceId)}
                  className="text-neutral-500 font-semibold">{t('이력')}</button>
                {canWrite && <button type="button" onClick={() => setForm({ row, period: null })} className="text-blue-600 font-semibold">{t('새 기간')}</button>}
              </div>
            </div>
            {[...row.periods].sort((a, b) => b.valid_from.localeCompare(a.valid_from)).map(p => {
              const act = periodRowActions(p as unknown as PeriodActionInput);
              return (
                <div key={p.version} className="flex justify-between items-center text-xs bg-neutral-50 dark:bg-neutral-800/40 rounded-lg px-3 py-2">
                  <span>{p.valid_from} ~ {p.valid_to || t('무기한')}</span>
                  <span className="font-mono font-bold">{formatCurrency(p.unit_price)}</span>
                  {act.kind === "CONTRACT" ? (
                    <Link href={`/${lang}/orders/sales-contracts?id=${act.contractId}`}
                      className="text-blue-600 hover:underline whitespace-normal">
                      {t('contract.price_row.badge').replace('{no}', act.contractNo)}
                    </Link>
                  ) : (
                    <span className="flex items-center gap-2">
                      {act.resumed && <span className="text-neutral-400 text-xs">{t('contract.price_row.resumed')}</span>}
                      {canWrite && (
                        <>
                          <button type="button" onClick={() => setForm({ row, period: p })} className="text-blue-600">{t('수정')}</button>
                          <button type="button" onClick={() => onDelete(row.priceId, p.version, row.rev)} className="text-red-500">{t('삭제')}</button>
                        </>
                      )}
                    </span>
                  )}
                </div>
              );
            })}
            {openHistory === row.priceId && <PriceHistoryList priceId={row.priceId} load={history} />}
          </div>
        ))}
      </div>
    </div>
  );
}
