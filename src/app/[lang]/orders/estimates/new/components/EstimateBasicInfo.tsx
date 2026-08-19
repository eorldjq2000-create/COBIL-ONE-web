"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { Client } from "../types";

interface EstimateBasicInfoProps {
  estimateNo: string;
  selectedClientId: string;
  setSelectedClientId: (val: string) => void;
  clients: Client[];
  expiryDate: string;
  setExpiryDate: (val: string) => void;
  memo: string;
  setMemo: (val: string) => void;
}

export function EstimateBasicInfo({
  estimateNo,
  selectedClientId,
  setSelectedClientId,
  clients,
  expiryDate,
  setExpiryDate,
  memo,
  setMemo,
}: EstimateBasicInfoProps) {
  const { t } = useLanguage();

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
      <div>
        <label htmlFor="estimatebasicinfo-input-1" className="block text-sm font-semibold text-slate-600 dark:text-slate-400 mb-2">
          {t("견적 번호")}
        </label>
        <input id="estimatebasicinfo-input-1"
          type="text"
          value={estimateNo}
          readOnly
          className="w-full bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 font-mono text-sm"
        />
      </div>
      <div>
        <label htmlFor="estimatebasicinfo-select-2" className="block text-sm font-semibold text-slate-600 dark:text-slate-400 mb-2">
          {t("거래처 선택")}
        </label>
        <select id="estimatebasicinfo-select-2"
          value={selectedClientId}
          onChange={(e) => setSelectedClientId(e.target.value)}
          className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-xl px-4 py-2.5 text-sm"
        >
          <option value="">{t("거래처를 선택해 주세요")}</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.client_name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="estimatebasicinfo-input-3" className="block text-sm font-semibold text-slate-600 dark:text-slate-400 mb-2">
          {t("만료 일자")}
        </label>
        <input id="estimatebasicinfo-input-3"
          type="date"
          value={expiryDate}
          onChange={(e) => setExpiryDate(e.target.value)}
          className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-xl px-4 py-2.5 text-sm"
        />
      </div>
      <div>
        <label htmlFor="estimatebasicinfo-input-4" className="block text-sm font-semibold text-slate-600 dark:text-slate-400 mb-2">
          {t("비고 (Memo)")}
        </label>
        <input id="estimatebasicinfo-input-4"
          type="text"
          value={memo}
          onChange={(e) => setMemo(e.target.value)}
          placeholder={t("특이사항을 입력하세요")}
          className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-xl px-4 py-2.5 text-sm"
        />
      </div>
    </div>
  );
}
