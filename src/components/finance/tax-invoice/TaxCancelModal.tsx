"use client";

import React, { useState } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { newIdempotencyKey, type ActionResult } from "@/hooks/tax-finance/useTaxInvoiceActions";
import TaxFlowModalShell, { fieldClass } from "./TaxFlowModalShell";

interface Props {
  busy: boolean;
  onClose: () => void;
  onCancel: (memo: string, key: string) => Promise<ActionResult>;
}

export default function TaxCancelModal({ busy, onClose, onCancel }: Props) {
  const { t } = useLanguage();
  const [memo, setMemo] = useState("");
  const [key, setKey] = useState(() => newIdempotencyKey());

  const submit = async () => {
    const r = await onCancel(memo.trim(), key);
    if (r.ok) onClose();
    else setKey(newIdempotencyKey());
  };

  return (
    <TaxFlowModalShell title={t("발행취소")} submitLabel={t("발행취소")} busy={busy} onClose={onClose} onSubmit={submit}>
      <p className="text-xs text-neutral-500">{t("국세청 전송 전에만 취소할 수 있습니다. 전송 후에는 수정발행을 이용하세요.")}</p>
      <input required maxLength={100} value={memo} onChange={(e) => setMemo(e.target.value)} placeholder={t("취소 사유")} className={fieldClass} />
    </TaxFlowModalShell>
  );
}
