"use client";

import React, { useState } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import type { TaxInvoice } from "@/hooks/tax-finance/types";
import { newIdempotencyKey, type IssueForm, type ActionResult } from "@/hooks/tax-finance/useTaxInvoiceActions";
import TaxFlowModalShell, { fieldClass } from "./TaxFlowModalShell";

interface Props {
  inv: TaxInvoice;
  busy: boolean;
  onClose: () => void;
  onIssue: (form: IssueForm, key: string) => Promise<ActionResult>;
}

function prefill(inv: TaxInvoice) {
  const snap = (inv.buyer_snapshot || {}) as Record<string, unknown>;
  const s = (k: string) => (typeof snap[k] === "string" ? (snap[k] as string) : "");
  return {
    corp_num: s("corp_num"),
    corp_name: s("corp_name") || inv.client || "",
    ceo_name: s("ceo_name"),
    addr: s("addr"),
    email: s("email"),
  };
}

export default function TaxIssueModal({ inv, busy, onClose, onIssue }: Props) {
  const { t, formatCurrency } = useLanguage();
  const [buyer, setBuyer] = useState(() => prefill(inv));
  const [itemName, setItemName] = useState("");
  const [dupIds, setDupIds] = useState<string[] | null>(null);
  const [confirmDup, setConfirmDup] = useState(false);
  const [key, setKey] = useState(() => newIdempotencyKey());

  const set = (field: keyof typeof buyer) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setBuyer((prev) => ({ ...prev, [field]: e.target.value }));

  const submit = async () => {
    const r = await onIssue({ buyer: { ...buyer, email: buyer.email || undefined }, item_name: itemName, confirm_duplicate: confirmDup }, key);
    if (r.ok) return onClose();
    setKey(newIdempotencyKey());
    if (r.code === "DUPLICATE_SUSPECTED") {
      const ids = Array.isArray(r.detail?.ids) ? (r.detail?.ids as string[]) : [];
      setDupIds(ids);
    }
  };

  return (
    <TaxFlowModalShell title={t("전자세금계산서 발행")} submitLabel={t("국세청 발행")} busy={busy} onClose={onClose} onSubmit={submit}>
      <p className="text-xs text-neutral-500">
        {inv.date} · {formatCurrency(inv.supply_amount)} + {formatCurrency(inv.tax_amount)}
      </p>
      <input required value={buyer.corp_num} onChange={set("corp_num")} placeholder={t("공급받는자 사업자등록번호")} className={fieldClass} />
      <input required value={buyer.corp_name} onChange={set("corp_name")} placeholder={t("상호")} className={fieldClass} />
      <input required value={buyer.ceo_name} onChange={set("ceo_name")} placeholder={t("대표자명")} className={fieldClass} />
      <input required value={buyer.addr} onChange={set("addr")} placeholder={t("사업장 주소")} className={fieldClass} />
      <input value={buyer.email} onChange={set("email")} placeholder={t("담당자 이메일(선택)")} className={fieldClass} />
      <input value={itemName} onChange={(e) => setItemName(e.target.value)} placeholder={t("품목명(비우면 공급가액)")} className={fieldClass} />
      {dupIds && (
        <label className="flex items-start gap-2 p-2 rounded-lg bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-xs">
          <input type="checkbox" checked={confirmDup} onChange={(e) => setConfirmDup(e.target.checked)} />
          <span>
            {t("같은 거래처·작성일·공급가액으로 발행한 세금계산서가 있습니다.")} ({dupIds.length})
            {" "}
            {t("중복 발행이 아님을 확인했습니다.")}
          </span>
        </label>
      )}
    </TaxFlowModalShell>
  );
}
