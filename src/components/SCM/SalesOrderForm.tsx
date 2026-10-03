"use client";

import React, { useState, useEffect } from "react"
import { Client, OrderItem } from "@/hooks/useSalesOrders"
import { db } from "@/lib/firebase"
import { collectionGroup, getDocs, limit, query, where } from "firebase/firestore"
import { useAuth } from "@/contexts/AuthContext"
import { toast } from "sonner"
import { Trash2, X } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext";
import SalesOrderCreditInfo, { type CreditErrorState } from "./SalesOrderCreditInfo";
import { useResolvedOrderPrices } from "@/hooks/sales/useClientPriceList";
import PriceSourceBadge from "@/components/sales/price-list/PriceSourceBadge";

export interface FormOrderItem extends OrderItem {
  item_id?: string | null;
  list_price?: number; price_list_version?: number; price_source?: string;
}

interface MasterItem {
  id: string; name?: string; item_name?: string; price?: number; unit_price?: number; spec?: string;
}

interface SalesOrderFormProps {
  clients: Client[];
  onCreate: (
    c: string, d: string, m: string, items: FormOrderItem[], override?: { reason: string }
  ) => Promise<boolean | { success?: boolean; code?: string; error?: string; detail?: unknown }>;
  onClose: () => void;
  initialDraft?: { clientId: string; memo: string; items: FormOrderItem[] };
}

export default function SalesOrderForm({ clients, onCreate, onClose, initialDraft }: SalesOrderFormProps) {
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const [selectedClientId, setSelectedClientId] = useState(initialDraft?.clientId || "");
  const [deliveryDate, setDeliveryDate] = useState("");
  const [memo, setMemo] = useState(initialDraft?.memo || "");
  const [masterItems, setMasterItems] = useState<MasterItem[]>([]);
  const [items, setItems] = useState<FormOrderItem[]>(
    initialDraft?.items && initialDraft.items.length > 0
      ? initialDraft.items
      : [{ item_id: null, item_name: "", qty: 1, unit_price: 0 }]
  );
  const [submitting, setSubmitting] = useState(false);
  const [creditError, setCreditError] = useState<CreditErrorState | null>(null);
  const { refresh: refreshPrices } = useResolvedOrderPrices(selectedClientId, items, setItems);

  useEffect(() => {
    if (!appUser?.company_code) return;
    const cc = appUser.company_code;
    const fetchMasterItems = async () => {
      try {
        const iSnap = await getDocs(query(collectionGroup(db, "Items"), where("company_code", "==", cc), limit(200)));
        const list = iSnap.docs
          .filter(d => d.ref.path.includes('/Lists/') && d.data().is_deleted !== true)
          .map(d => ({ id: d.id, ...d.data() } as MasterItem));
        setMasterItems(list);
      } catch (err) {
        console.error("품목 마스터 로드 실패:", err);
      }
    };
    fetchMasterItems();
  }, [appUser?.company_code]);

  const handleSelectMasterItem = (idx: number, masterItemId: string) => {
    if (!masterItemId) return;
    const mItem = masterItems.find(m => m.id === masterItemId);
    if (!mItem) return;
    const updated = [...items];
    const unitPrice = mItem.price ?? mItem.unit_price ?? 0;
    updated[idx] = {
      ...updated[idx],
      item_id: mItem.id,
      item_name: mItem.name || mItem.item_name || "",
      unit_price: unitPrice,
    };
    setItems(updated);
  };

  const handleItemChange = (idx: number, field: keyof FormOrderItem, value: unknown) => {
    const updated = [...items];
    if (field === "item_name") {
      updated[idx] = { ...updated[idx], item_name: String(value), item_id: null };
    } else {
      updated[idx] = { ...updated[idx], [field]: Number(value) || 0 };
    }
    setItems(updated);
  };

  const handleSubmit = async (e?: React.FormEvent, overrideReason?: string) => {
    if (e) e.preventDefault();
    setSubmitting(true);
    setCreditError(null);
    const override = overrideReason ? { reason: overrideReason } : undefined;
    const res = await onCreate(selectedClientId, deliveryDate, memo, items, override);
    setSubmitting(false);

    if (res === true || (typeof res === "object" && (res as { success?: boolean })?.success)) {
      onClose();
    } else if (
      typeof res === "object" &&
      (res as { code?: string })?.code === "CREDIT_LIMIT_EXCEEDED"
    ) {
      setCreditError(res as CreditErrorState);
    } else if (typeof res === "object" && (res as { code?: string })?.code === "PRICE_CHANGED") refreshPrices();
  };

  const totalAmount = items.reduce((sum, item) => sum + (item.qty * item.unit_price), 0);

  return (
    <form onSubmit={handleSubmit} className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 mb-8 shadow-sm flex flex-col gap-5 animate-in slide-in-from-top-4 duration-200">
      <div className="flex justify-between items-center">
        <h3 className="font-bold text-lg text-neutral-800 dark:text-white">{t('신규 수주 등록 기안서')}</h3>
        <button type="button" onClick={onClose} aria-label={t('닫기')} className="p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition-colors"><X className="w-5 h-5" /></button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label htmlFor="salesorderform-select-2" className="block text-xs font-semibold text-neutral-500 mb-1">{t('고객 거래처')}</label>
          <select id="salesorderform-select-2" required value={selectedClientId} disabled={submitting} onChange={e => { setSelectedClientId(e.target.value); setCreditError(null); }} className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm">
            <option value="">{t('거래처 선택')}</option>
            {clients.map(c => <option key={c.id} value={c.id}>{c.client_name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="salesorderform-input-3" className="block text-xs font-semibold text-neutral-500 mb-1">{t('납기 요구 기한')}</label>
          <input id="salesorderform-input-3" type="date" required value={deliveryDate} disabled={submitting} onChange={e => setDeliveryDate(e.target.value)} className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm" />
        </div>
      </div>

      {selectedClientId && (
        <SalesOrderCreditInfo
          clientId={selectedClientId}
          totalAmount={totalAmount}
          serverError={creditError}
          onOverrideSubmit={(reason) => handleSubmit(undefined, reason)}
          submitting={submitting}
        />
      )}

      <div className="border-t border-neutral-200 dark:border-neutral-800 pt-4">
        <div className="flex justify-between items-center mb-3">
          <h4 className="font-bold text-sm text-neutral-800 dark:text-white">{t('품목 상세 명세')}</h4>
          <button type="button" disabled={submitting} onClick={() => setItems([...items, { item_id: null, item_name: "", qty: 1, unit_price: 0 }])} className="text-xs bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 px-3 py-1.5 rounded-lg font-semibold">{t('품목 추가')}</button>
        </div>

        <div className="space-y-3">
          {items.map((item, idx) => (
            <div key={idx} className="flex flex-col md:flex-row gap-3 items-end">
              <div className="flex-1 w-full space-y-1">
                {masterItems.length > 0 && (
                  <select disabled={submitting} value={item.item_id || ""} onChange={e => handleSelectMasterItem(idx, e.target.value)} className="w-full text-xs bg-neutral-100 dark:bg-neutral-800 rounded-lg px-2 py-1 text-neutral-600 dark:text-neutral-300 outline-none cursor-pointer">
                    <option value="">{t('품목을 선택하세요')} ▾</option>
                    {masterItems.map(m => <option key={m.id} value={m.id}>{m.name || m.item_name} {m.spec ? `(${m.spec})` : ''}</option>)}
                  </select>
                )}
                <input type="text" required disabled={submitting} value={item.item_name} onChange={e => handleItemChange(idx, "item_name", e.target.value)} placeholder={t('품목명 입력')} className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm" />
              </div>
              <div className="w-full md:w-32">
                <input type="number" required min={1} disabled={submitting} value={item.qty} onChange={e => handleItemChange(idx, "qty", e.target.value)} className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm font-bold text-right" />
              </div>
              <div className="w-full md:w-44">
                <input type="number" required min={0} disabled={submitting} value={item.unit_price} onChange={e => handleItemChange(idx, "unit_price", e.target.value)} className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm font-bold text-right" />
                <PriceSourceBadge source={item.price_source} />
              </div>
              <div className="w-full md:w-44 p-2.5 bg-neutral-50 dark:bg-neutral-800/40 rounded-xl text-right text-sm font-mono font-bold text-neutral-700 dark:text-neutral-300">
                {formatCurrency((item.qty * item.unit_price))}</div>
              {items.length > 1 && (
                <button type="button" disabled={submitting} onClick={() => setItems(items.filter((_, i) => i !== idx))} className="p-3 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/20 rounded-xl"><Trash2 className="w-4.5 h-4.5" /></button>
              )}
            </div>
          ))}
        </div>
      </div>

      <input type="text" disabled={submitting} value={memo} onChange={e => setMemo(e.target.value)} placeholder={t('메모 기입')} className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm" />

      <div className="flex justify-between items-center border-t border-neutral-200 dark:border-neutral-800 pt-4">
        <div>
          <span className="text-xs text-neutral-400 block">{t('총 수주 계약액')}</span>
          <span className="text-xl font-black text-blue-600 dark:text-blue-400 font-mono">{formatCurrency(totalAmount)}</span>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="px-5 py-3 bg-neutral-100 dark:bg-neutral-800 rounded-xl text-sm font-bold">{t('취소')}</button>
          <button type="submit" disabled={submitting} className="px-6 py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-xl text-sm shadow-md">
            {submitting ? "수주 등록 중..." : "수주 등록 및 확정"}
          </button>
        </div>
      </div>
    </form>
  );
}
