"use client";

import React, { useState, useEffect } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from "@/components/common/ModalPortal";
import { toast } from "sonner";
import { v2Mutate } from "@/lib/v2/client";
import {
  CustomerFormData,
  getDefaultCustomerForm,
  validateCustomerForm,
  getCustomerValidationMessage,
  NOTICE_VERSION,
  ALLOWED_EXTRACT_FIELDS,
  DEFAULT_SELECTED_FIELDS,
  OCR_MESSAGES,
  type ExtractField,
} from "./crmCustomer.logic";
import { v2AuthFetch } from '@/lib/v2/authFetch';

interface CrmCustomerModalProps {
  isOpen: boolean;
  onClose: () => void;
  customer?: any | null;
  onSaved: () => void;
}

export function CrmCustomerModal({ isOpen, onClose, customer, onSaved }: CrmCustomerModalProps) {
  const { t } = useLanguage();
  const [form, setForm] = useState<CustomerFormData>(getDefaultCustomerForm());
  const [saving, setSaving] = useState(false);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [showOcr, setShowOcr] = useState(false);
  const [consentAcknowledged, setConsentAcknowledged] = useState(false);
  const [selectedFields, setSelectedFields] = useState<ExtractField[]>([...DEFAULT_SELECTED_FIELDS]);
  const [fileId, setFileId] = useState<string>("");
  const isEdit = Boolean(customer?.id);

  useEffect(() => {
    if (customer) {
      setForm(getDefaultCustomerForm({
        customer_name: customer.customer_name || customer.legal_name || customer.trade_name || "",
        business_number: customer.business_number || customer.tax_number || "",
        contact_person: customer.contact_person || customer.contact_name || "",
        contact_phone: customer.contact_phone || "",
        contact_email: customer.contact_email || customer.email || "",
        customer_grade: (customer.customer_grade || "C") as any,
        status: (customer.status || "ACTIVE") as any,
        notes: customer.notes || "",
      }));
    } else {
      setForm(getDefaultCustomerForm());
      setConsentAcknowledged(false);
      setSelectedFields([...DEFAULT_SELECTED_FIELDS]);
      setFileId("");
    }
  }, [customer, isOpen]);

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
      setForm((prev) => ({
        ...prev,
        customer_name: parsed.company_name || prev.customer_name,
        contact_person: parsed.contact_name || prev.contact_person,
        contact_email: parsed.email || prev.contact_email,
        contact_phone: parsed.phone || prev.contact_phone,
      }));
      toast.success(OCR_MESSAGES.ocrSuccess);
      setShowOcr(false);
    } catch (err: any) {
      toast.error(err.message || OCR_MESSAGES.ocrError);
    } finally {
      setOcrLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errCode = validateCustomerForm(form);
    if (errCode) return toast.error(getCustomerValidationMessage(errCode, t));
    setSaving(true);
    try {
      const partyCode = form.business_number ? form.business_number.replace(/\D/g, "") : `PT-${Date.now()}`;
      await v2Mutate(isEdit ? `/api/v2/r/parties/${customer.id}` : "/api/v2/r/parties", {
        method: isEdit ? "PATCH" : "POST",
        body: JSON.stringify({
          ...(isEdit ? { row_version: customer.row_version } : { party_code: partyCode }),
          legal_name: form.customer_name,
          trade_name: form.customer_name,
          tax_number: form.business_number ? form.business_number.replace(/\D/g, "").slice(0, 10) : undefined,
        }),
      });
      toast.success(isEdit ? t("고객사 정보가 성공적으로 수정되었습니다.") : t("고객사가 성공적으로 등록되었습니다."));
      onSaved();
      onClose();
    } catch (err: any) {
      toast.error(err.message || t("고객사 저장 실패"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
        <div className="bg-white dark:bg-neutral-900 rounded-xl p-6 max-w-lg w-full space-y-4 shadow-xl max-h-[90vh] overflow-y-auto">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold">{isEdit ? t("고객사 정보 수정") : t("신규 고객사 등록")}</h3>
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

          <form onSubmit={handleSubmit} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div><label className="block font-semibold mb-1">{t("고객사명")} *</label><input required value={form.customer_name} onChange={(e) => setForm({ ...form, customer_name: e.target.value })} className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700" /></div>
              <div><label className="block font-semibold mb-1">{t("사업자등록번호")}</label><input value={form.business_number} onChange={(e) => setForm({ ...form, business_number: e.target.value })} placeholder="123-45-67890" className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700" /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="block font-semibold mb-1">{t("담당자명")}</label><input value={form.contact_person} onChange={(e) => setForm({ ...form, contact_person: e.target.value })} className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700" /></div>
              <div><label className="block font-semibold mb-1">{t("연락처")}</label><input value={form.contact_phone} onChange={(e) => setForm({ ...form, contact_phone: e.target.value })} className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700" /></div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2"><label className="block font-semibold mb-1">{t("이메일")}</label><input type="email" value={form.contact_email} onChange={(e) => setForm({ ...form, contact_email: e.target.value })} className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700" /></div>
              <div><label className="block font-semibold mb-1">{t("고객 등급")}</label><select value={form.customer_grade} onChange={(e) => setForm({ ...form, customer_grade: e.target.value as any })} className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700"><option value="A">A</option><option value="B">B</option><option value="C">C</option><option value="D">D</option></select></div>
            </div>
            <div><label className="block font-semibold mb-1">{t("상태")}</label><select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as any })} className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700"><option value="ACTIVE">{t("활성")}</option><option value="INACTIVE">{t("비활성")}</option></select></div>
            <div><label className="block font-semibold mb-1">{t("메모")}</label><textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700" /></div>
            <div className="flex justify-end gap-2 pt-3">
              <button type="button" onClick={onClose} className="px-4 py-2 border rounded dark:border-neutral-700">{t("취소")}</button>
              <button type="submit" disabled={saving} className="px-4 py-2 bg-indigo-600 text-white font-bold rounded hover:bg-indigo-700 disabled:opacity-50">{isEdit ? t("저장") : t("등록하기")}</button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
