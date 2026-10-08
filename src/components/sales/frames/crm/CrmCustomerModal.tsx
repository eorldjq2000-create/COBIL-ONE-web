"use client";

import React, { useState, useEffect } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from "@/components/common/ModalPortal";
import { toast } from "sonner";
import {
  CustomerFormData,
  getDefaultCustomerForm,
  validateCustomerForm,
  getCustomerValidationMessage,
} from "./crmCustomer.logic";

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
  const isEdit = Boolean(customer?.id);

  useEffect(() => {
    if (customer) {
      setForm(getDefaultCustomerForm({
        customer_name: customer.customer_name || customer.company_name || "",
        business_number: customer.business_number || "",
        contact_person: customer.contact_person || customer.contact_name || "",
        contact_phone: customer.contact_phone || "",
        contact_email: customer.contact_email || "",
        customer_grade: (customer.customer_grade || customer.grade || "C") as any,
        status: (customer.status || "ACTIVE") as any,
        notes: customer.notes || "",
      }));
    } else {
      setForm(getDefaultCustomerForm());
    }
  }, [customer, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errCode = validateCustomerForm(form);
    if (errCode) {
      toast.error(getCustomerValidationMessage(errCode, t));
      return;
    }
    setSaving(true);
    try {
      const url = isEdit ? `/api/sales/crm/customers/${customer.id}` : "/api/sales/crm/customers";
      const res = await fetch(url, {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || t("고객사 저장 실패"));
      }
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
        <div className="bg-white dark:bg-neutral-900 rounded-xl p-6 max-w-lg w-full space-y-4 shadow-xl">
          <h3 className="text-lg font-bold">{isEdit ? t("고객사 정보 수정") : t("신규 고객사 등록")}</h3>
          <form onSubmit={handleSubmit} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">{t("고객사명")} *</label>
                <input required value={form.customer_name} onChange={(e) => setForm({ ...form, customer_name: e.target.value })} className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700" />
              </div>
              <div>
                <label className="block font-semibold mb-1">{t("사업자등록번호")}</label>
                <input value={form.business_number} onChange={(e) => setForm({ ...form, business_number: e.target.value })} placeholder="123-45-67890" className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">{t("담당자명")}</label>
                <input value={form.contact_person} onChange={(e) => setForm({ ...form, contact_person: e.target.value })} className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700" />
              </div>
              <div>
                <label className="block font-semibold mb-1">{t("연락처")}</label>
                <input value={form.contact_phone} onChange={(e) => setForm({ ...form, contact_phone: e.target.value })} className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="block font-semibold mb-1">{t("이메일")}</label>
                <input type="email" value={form.contact_email} onChange={(e) => setForm({ ...form, contact_email: e.target.value })} className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700" />
              </div>
              <div>
                <label className="block font-semibold mb-1">{t("고객 등급")}</label>
                <select value={form.customer_grade} onChange={(e) => setForm({ ...form, customer_grade: e.target.value as any })} className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700">
                  <option value="A">A</option><option value="B">B</option><option value="C">C</option><option value="D">D</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block font-semibold mb-1">{t("상태")}</label>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as any })} className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700">
                <option value="ACTIVE">{t("활성")}</option><option value="INACTIVE">{t("비활성")}</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">{t("메모")}</label>
              <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700" />
            </div>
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
