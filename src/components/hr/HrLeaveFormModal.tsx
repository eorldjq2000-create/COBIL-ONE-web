"use client";

import React from "react";
import { X } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface HrLeaveFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: any) => void;
  leaveForm: any;
  setLeaveForm: React.Dispatch<React.SetStateAction<any>>;
}

export function HrLeaveFormModal({
  isOpen,
  onClose,
  onSubmit,
  leaveForm,
  setLeaveForm,
}: HrLeaveFormModalProps) {
  const { t } = useLanguage();

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(leaveForm);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-md border border-gray-200 dark:border-neutral-800 overflow-hidden">
        <div className="flex items-center justify-between p-5 border-b dark:border-neutral-800">
          <h2 className="font-bold dark:text-white">{t('휴가 신청')}</h2>
          <button onClick={onClose} className="cursor-pointer">
            <X className="w-5 h-5 text-gray-400 hover:text-gray-600" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label htmlFor="hrleaveformmodal-input-1" className="text-sm font-medium text-gray-700 dark:text-gray-300">{t('신청자명 *')}</label>
            <input id="hrleaveformmodal-input-1"
              required
              value={leaveForm.employee_name}
              onChange={(e) => setLeaveForm((f: any) => ({ ...f, employee_name: e.target.value }))}
              className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent"
              placeholder={t('본인 이름 입력')}
            />
          </div>
          <div>
            <label htmlFor="hrleaveformmodal-select-2" className="text-sm font-medium text-gray-700 dark:text-gray-300">{t('휴가 구분')}</label>
            <select id="hrleaveformmodal-select-2"
              value={leaveForm.type}
              onChange={(e) => setLeaveForm((f: any) => ({ ...f, type: e.target.value }))}
              className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-900"
            >
              {["연차", "반차(오전)", "반차(오후)", "병가", "경조사", "공가"].map((opt) => (
                <option key={opt}>{opt}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="hrleaveformmodal-input-3" className="text-sm font-medium text-gray-700 dark:text-gray-300">{t('시작일 *')}</label>
              <input id="hrleaveformmodal-input-3"
                required
                type="date"
                value={leaveForm.start_date}
                onChange={(e) => setLeaveForm((f: any) => ({ ...f, start_date: e.target.value }))}
                className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent font-semibold"
              />
            </div>
            <div>
              <label htmlFor="hrleaveformmodal-input-4" className="text-sm font-medium text-gray-700 dark:text-gray-300">{t('종료일')}</label>
              <input id="hrleaveformmodal-input-4"
                type="date"
                value={leaveForm.end_date}
                onChange={(e) => setLeaveForm((f: any) => ({ ...f, end_date: e.target.value }))}
                className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent font-semibold"
              />
            </div>
          </div>
          <div>
            <label htmlFor="hrleaveformmodal-input-5" className="text-sm font-medium text-gray-700 dark:text-gray-300">{t('사유')}</label>
            <input id="hrleaveformmodal-input-5"
              value={leaveForm.reason}
              onChange={(e) => setLeaveForm((f: any) => ({ ...f, reason: e.target.value }))}
              className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent"
              placeholder={t('선택 입력')}
            />
          </div>
          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm font-medium cursor-pointer"
            >
              {t('취소')}
            </button>
            <button
              type="submit"
              className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium cursor-pointer"
            >
              {t('신청')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
