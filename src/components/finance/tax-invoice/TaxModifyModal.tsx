"use client";

import React, { useState } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { toKstDateString } from "@/lib/kst";
import type { TaxInvoice } from "@/hooks/tax-finance/types";
import { newIdempotencyKey, type ModifyForm, type ActionResult } from "@/hooks/tax-finance/useTaxInvoiceActions";
import TaxFlowModalShell, { fieldClass } from "./TaxFlowModalShell";

interface Props {
  inv: TaxInvoice;
  busy: boolean;
  onClose: () => void;
  onModify: (form: ModifyForm, key: string) => Promise<ActionResult>;
}

export function buildModifyInput(reason: number, amount: string, date: string): ModifyForm["input"] {
  const n = Number(amount);
  switch (reason) {
    case 1: return amount.trim() ? { corrected_supply: n } : {};
    case 2: return { change_supply: n, change_date: date };
    case 3: return { return_supply: n, return_date: date };
    case 4: return { cancel_date: date };
    case 5: return { zero_tax_rate: true, letter_of_credit_date: date };
    default: return {};
  }
}

export default function TaxModifyModal({ inv, busy, onClose, onModify }: Props) {
  const { t } = useLanguage();
  const [reason, setReason] = useState(1);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(() => toKstDateString());
  const [key, setKey] = useState(() => newIdempotencyKey());
  const needsAmount = reason === 1 || reason === 2 || reason === 3;
  const needsDate = reason >= 2 && reason <= 5;

  const submit = async () => {
    const r = await onModify({ reason, input: buildModifyInput(reason, amount, date) }, key);
    if (r.ok) onClose();
    else setKey(newIdempotencyKey());
  };

  return (
    <TaxFlowModalShell title={t("수정세금계산서 발행")} submitLabel={t("수정발행")} busy={busy} onClose={onClose} onSubmit={submit}>
      <p className="text-xs text-neutral-500">
        {t("원본 승인번호")}: {inv.nts_confirm_no}
      </p>
      <select value={reason} onChange={(e) => setReason(Number(e.target.value))} className={fieldClass}>
        <option value={1}>{t("1. 기재사항 착오·정정")}</option>
        <option value={2}>{t("2. 공급가액 변동")}</option>
        <option value={3}>{t("3. 환입")}</option>
        <option value={4}>{t("4. 계약의 해제")}</option>
        <option value={5}>{t("5. 내국신용장 사후 개설")}</option>
        <option value={6}>{t("6. 착오에 의한 이중 발급")}</option>
      </select>
      {needsAmount && (
        <input
          type="number"
          required={reason !== 1}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder={reason === 1 ? t("정정 공급가액(비우면 원본과 같음)") : reason === 2 ? t("변동 공급가액(감소는 음수)") : t("환입 공급가액")}
          className={fieldClass}
        />
      )}
      {needsDate && (
        <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} className={fieldClass} aria-label={t("작성일")} />
      )}
      <p className="text-[11px] text-neutral-400">{t("수정 사유에 따라 원본 상쇄(음수) 계산서와 새 계산서가 함께 발행될 수 있습니다.")}</p>
    </TaxFlowModalShell>
  );
}
