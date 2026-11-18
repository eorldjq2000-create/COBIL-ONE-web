"use client";

import React, { useState } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from "@/components/common/ModalPortal";
import { toast } from "sonner";
import {
  NOTICE_VERSION,
  ALLOWED_EXTRACT_FIELDS,
  DEFAULT_SELECTED_FIELDS,
  OCR_MESSAGES,
  type ExtractField,
} from "./crmCustomer.logic";
import { v2AuthFetch } from '@/lib/v2/authFetch';

interface CrmLeadModalProps {
  isOpen: boolean;
  onClose: () => void;
  leadForm: {
    company_name: string;
    contact_name: string;
    contact_phone: string;
    contact_email: string;
    interest_item: string;
    estimated_budget: number;
  };
  setLeadForm: React.Dispatch<React.SetStateAction<any>>;
  onSubmit: (e: React.FormEvent) => void;
}

export function CrmLeadModal({
  isOpen,
  onClose,
  leadForm,
  setLeadForm,
  onSubmit,
}: CrmLeadModalProps) {
  const { t } = useLanguage();
  const [showOcr, setShowOcr] = useState(false);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [consentAcknowledged, setConsentAcknowledged] = useState(false);
  const [selectedFields, setSelectedFields] = useState<ExtractField[]>([...DEFAULT_SELECTED_FIELDS]);
  const [fileId, setFileId] = useState<string>("");

  if (!isOpen) return null;

  const toggleField = (f: ExtractField) => setSelectedFields(prev => prev.includes(f) ? prev.filter(x => x !== f) : [...prev, f]);

  const handleOcr = async () => {
    if (!consentAcknowledged) return toast.error(OCR_MESSAGES.consentRequired);
    if (selectedFields.length === 0) return toast.error(OCR_MESSAGES.fieldsRequired);
    const currentFileId = fileId || crypto.randomUUID();
    const idemKey = crypto.randomUUID();
    setOcrLoading(true);
    try {
      const res = await v2AuthFetch("/api/v2/crm/ocr/business-card", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": idemKey },
        body: JSON.stringify({ file_id: currentFileId, selected_fields: selectedFields, notice_version: NOTICE_VERSION, consent_acknowledged: true, idempotency_key: idemKey }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || OCR_MESSAGES.ocrFailed);
      const parsed = data.parsed_fields || {};
      setLeadForm((prev: any) => ({
        ...prev,
        company_name: parsed.company_name || prev.company_name,
        contact_name: parsed.contact_name || prev.contact_name,
        contact_phone: parsed.phone || prev.contact_phone,
        contact_email: parsed.email || prev.contact_email,
      }));
      toast.success(OCR_MESSAGES.ocrSuccess);
      setShowOcr(false);
    } catch (err: any) {
      toast.error(err.message || OCR_MESSAGES.ocrError);
    } finally {
      setOcrLoading(false);
    }
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-neutral-900 rounded-xl p-6 max-w-md w-full space-y-4 shadow-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold">{t("신규 리드 등록")}</h3>
          <button type="button" onClick={() => setShowOcr(!showOcr)} className="px-2.5 py-1 text-xs font-semibold bg-indigo-50 text-indigo-600 rounded-md dark:bg-indigo-950 dark:text-indigo-400">
            {showOcr ? OCR_MESSAGES.closeOcr : OCR_MESSAGES.openOcr}
          </button>
        </div>

        {showOcr && (
          <div className="p-3 bg-neutral-50 dark:bg-neutral-800 rounded-lg space-y-2 text-xs border border-neutral-200 dark:border-neutral-700">
            <div className="font-semibold text-neutral-700 dark:text-neutral-200">{OCR_MESSAGES.vendorLabel}: Google Gemini / Upstage Document Digitization ({OCR_MESSAGES.versionLabel}: {NOTICE_VERSION})</div>
            <p className="text-neutral-500 dark:text-neutral-400 text-[11px]">{OCR_MESSAGES.purposeLabel}: {OCR_MESSAGES.purposeDesc} | {OCR_MESSAGES.retentionLabel}: {OCR_MESSAGES.retentionDesc}</p>
            <div className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">{OCR_MESSAGES.warningSensitive}</div>
            <div className="flex flex-wrap gap-2 pt-1">
              {ALLOWED_EXTRACT_FIELDS.map((f) => (
                <label key={f} className="inline-flex items-center gap-1 cursor-pointer">
                  <input type="checkbox" checked={selectedFields.includes(f)} onChange={() => toggleField(f)} /><span>{f}</span>
                </label>
              ))}
            </div>
            <label className="flex items-center gap-1.5 pt-1 cursor-pointer font-medium text-neutral-800 dark:text-neutral-200">
              <input type="checkbox" checked={consentAcknowledged} onChange={(e) => setConsentAcknowledged(e.target.checked)} />
              <span>{OCR_MESSAGES.consentText}</span>
            </label>
            <div className="flex items-center gap-2 pt-1">
              <input type="file" accept="image/*" onChange={(e) => setFileId(e.target.files?.[0] ? crypto.randomUUID() : "")} className="text-xs" />
              <button type="button" onClick={handleOcr} disabled={!consentAcknowledged || selectedFields.length === 0 || ocrLoading} className="px-3 py-1 bg-indigo-600 text-white font-semibold rounded disabled:opacity-50">
                {ocrLoading ? OCR_MESSAGES.extracting : OCR_MESSAGES.runOcr}
              </button>
            </div>
          </div>
        )}

        <form onSubmit={onSubmit} className="space-y-3 text-xs">
          <div><label className="block font-semibold mb-1">{t("회사명")} *</label><input required value={leadForm.company_name} onChange={(e) => setLeadForm({ ...leadForm, company_name: e.target.value })} className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700" /></div>
          <div><label className="block font-semibold mb-1">{t("담당자명")} *</label><input required value={leadForm.contact_name} onChange={(e) => setLeadForm({ ...leadForm, contact_name: e.target.value })} className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700" /></div>
          <div><label className="block font-semibold mb-1">{t("연락처")}</label><input value={leadForm.contact_phone} onChange={(e) => setLeadForm({ ...leadForm, contact_phone: e.target.value })} className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700" /></div>
          <div><label className="block font-semibold mb-1">{t("이메일")}</label><input type="email" value={leadForm.contact_email} onChange={(e) => setLeadForm({ ...leadForm, contact_email: e.target.value })} className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700" /></div>
          <div><label className="block font-semibold mb-1">{t("관심 품목")}</label><input value={leadForm.interest_item} onChange={(e) => setLeadForm({ ...leadForm, interest_item: e.target.value })} className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700" /></div>
          <div><label className="block font-semibold mb-1">{t("예상 예산 (원)")}</label><input type="number" value={leadForm.estimated_budget} onChange={(e) => setLeadForm({ ...leadForm, estimated_budget: Number(e.target.value) })} className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700" /></div>
          <div className="flex justify-end gap-2 pt-3">
            <button type="button" onClick={onClose} className="px-4 py-2 border rounded dark:border-neutral-700">{t("취소")}</button>
            <button type="submit" className="px-4 py-2 bg-indigo-600 text-white font-bold rounded">{t("등록하기")}</button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
}
