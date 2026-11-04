"use client";

import React, { useEffect, useState } from "react";
import { AlertCircle, RefreshCw, Send, FilePen, Ban } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import type { TaxInvoice } from "@/hooks/tax-finance/types";
import { useTaxInvoiceActions } from "@/hooks/tax-finance/useTaxInvoiceActions";
import { invoiceActions } from "@/lib/finance/taxInvoice/issueFlow/invoiceBadge";
import TaxInvoiceStateBadge from "./TaxInvoiceStateBadge";
import TaxIssueModal from "./TaxIssueModal";
import TaxModifyModal from "./TaxModifyModal";
import TaxCancelModal from "./TaxCancelModal";

interface Props {
  invoices: TaxInvoice[];
  loading: boolean;
  providerReady: boolean;
  canWrite: boolean;
  autoIssueId: string | null;
  onAutoIssueHandled: () => void;
}

type ModalState = { kind: "issue" | "modify" | "cancel"; inv: TaxInvoice } | null;

const actionBtn = "inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-40";

export default function TaxInvoiceTable({ invoices, loading, providerReady, canWrite, autoIssueId, onAutoIssueHandled }: Props) {
  const { t, formatCurrency } = useLanguage();
  const actions = useTaxInvoiceActions();
  const [modal, setModal] = useState<ModalState>(null);

  useEffect(() => {
    if (!autoIssueId) return;
    const target = invoices.find((row) => row.id === autoIssueId);
    if (!target) return;
    onAutoIssueHandled();
    if (providerReady && canWrite && invoiceActions(target, providerReady).canIssue) setModal({ kind: "issue", inv: target });
  }, [autoIssueId, invoices, providerReady, canWrite, onAutoIssueHandled]);

  if (loading) return <div className="h-16 bg-neutral-100 dark:bg-neutral-800 rounded-xl animate-pulse" />;
  if (invoices.length === 0) {
    return (
      <div className="p-8 text-center bg-neutral-50 dark:bg-neutral-950 rounded-2xl border border-dashed border-neutral-300 dark:border-neutral-800 space-y-3">
        <AlertCircle className="w-10 h-10 text-neutral-400 mx-auto" />
        <p className="text-sm font-bold text-neutral-700 dark:text-neutral-300">{t("등록된 세금계산서 발행 기록이 없습니다.")}</p>
      </div>
    );
  }

  const close = () => setModal(null);
  const busy = (id: string) => actions.busyId === id;

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-left text-xs">
        <thead>
          <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-400 font-extrabold uppercase">
            <th className="py-2.5 px-3">{t("승인번호")}</th>
            <th className="py-2.5 px-3">{t("구분")}</th>
            <th className="py-2.5 px-3">{t("거래처명")}</th>
            <th className="py-2.5 px-3 text-right">{t("공급가액")}</th>
            <th className="py-2.5 px-3 text-right">{t("세액(10%)")}</th>
            <th className="py-2.5 px-3 text-center">{t("상태")}</th>
            {canWrite && providerReady && <th className="py-2.5 px-3 text-center">{t("발행 작업")}</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800 font-mono">
          {invoices.map((inv) => {
            const flags = invoiceActions(inv, providerReady);
            return (
              <tr key={inv.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                <td className="py-3 px-3 font-bold text-neutral-900 dark:text-white">{inv.app_no}</td>
                <td className="py-3 px-3">
                  <span className={`px-2 py-0.5 rounded text-[11px] font-black ${inv.type === "매출" ? "bg-blue-100 text-blue-700" : "bg-purple-100 text-purple-700"}`}>
                    {inv.type}
                  </span>
                </td>
                <td className="py-3 px-3 font-bold">{inv.client}</td>
                <td className="py-3 px-3 text-right">{formatCurrency(inv.supply_amount)}</td>
                <td className="py-3 px-3 text-right font-bold text-blue-600">{formatCurrency(inv.tax_amount)}</td>
                <td className="py-3 px-3 text-center"><TaxInvoiceStateBadge inv={inv} /></td>
                {canWrite && providerReady && (
                  <td className="py-3 px-3">
                    <div className="flex flex-wrap justify-center gap-1">
                      {flags.canIssue && <button type="button" disabled={busy(inv.id)} onClick={() => setModal({ kind: "issue", inv })} className={actionBtn}><Send className="w-3 h-3" />{t("발행")}</button>}
                      {flags.canRefresh && <button type="button" disabled={busy(inv.id)} onClick={() => actions.refresh(inv.id)} className={actionBtn}><RefreshCw className={`w-3 h-3 ${busy(inv.id) ? "animate-spin" : ""}`} />{t("새로고침")}</button>}
                      {flags.canModify && <button type="button" disabled={busy(inv.id)} onClick={() => setModal({ kind: "modify", inv })} className={actionBtn}><FilePen className="w-3 h-3" />{t("수정발행")}</button>}
                      {flags.canCancel && <button type="button" disabled={busy(inv.id)} onClick={() => setModal({ kind: "cancel", inv })} className={actionBtn}><Ban className="w-3 h-3" />{t("발행취소")}</button>}
                    </div>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>

      {modal?.kind === "issue" && (
        <TaxIssueModal inv={modal.inv} busy={busy(modal.inv.id)} onClose={close} onIssue={(form, key) => actions.issue(modal.inv.id, form, key)} />
      )}
      {modal?.kind === "modify" && (
        <TaxModifyModal inv={modal.inv} busy={busy(modal.inv.id)} onClose={close} onModify={(form, key) => actions.modify(modal.inv.id, form, key)} />
      )}
      {modal?.kind === "cancel" && (
        <TaxCancelModal busy={busy(modal.inv.id)} onClose={close} onCancel={(memo, key) => actions.cancel(modal.inv.id, memo, key)} />
      )}
    </div>
  );
}
