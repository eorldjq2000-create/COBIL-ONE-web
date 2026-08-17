"use client";

import React from 'react';
import { useLanguage } from "@/contexts/LanguageContext";
import { LEAVE_TYPES } from "./constants";

interface LeaveFormSectionProps {
  leaveType: string;
  setLeaveType: (v: string) => void;
  leaveHours: string;
  setLeaveHours: (v: string) => void;
  startDate: string;
  setStartDate: (v: string) => void;
  endDate: string;
  setEndDate: (v: string) => void;
  reason: string;
  setReason: (v: string) => void;
}

export function LeaveFormSection({
  leaveType,
  setLeaveType,
  leaveHours,
  setLeaveHours,
  startDate,
  setStartDate,
  endDate,
  setEndDate,
  reason,
  setReason
}: LeaveFormSectionProps) {
  const { t } = useLanguage();

  return (
    <div className="space-y-4 border-t dark:border-neutral-800 pt-4 animate-in slide-in-from-top-2">
      <div>
        <label htmlFor="leaveformsection-select-1" className="text-xs text-gray-400 font-bold block mb-1">{t('휴가 종류 및 분류 *')}</label>
        <select id="leaveformsection-select-1"
          value={leaveType}
          onChange={e => setLeaveType(e.target.value)}
          className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-900 text-gray-800 dark:text-white"
        >
          {LEAVE_TYPES.map(l => (
            <option key={l.id} value={l.id}>{l.label}</option>
          ))}
        </select>
      </div>

      {leaveType === 'ANNUAL_HOUR' && (
        <div className="animate-in slide-in-from-top-1">
          <label htmlFor="leaveformsection-select-2" className="text-xs text-indigo-650 dark:text-indigo-400 font-bold block mb-1">
            {t('⏱️ 연차 사용 시간 (시간 단위)')}
          </label>
          <select id="leaveformsection-select-2"
            value={leaveHours}
            onChange={e => setLeaveHours(e.target.value)}
            className="w-full px-3 py-2 border border-indigo-300 dark:border-indigo-800 rounded-lg text-sm bg-white dark:bg-neutral-900 text-indigo-600 dark:text-indigo-400 font-black"
          >
            {[1, 2, 3, 4, 5, 6, 7, 8].map(h => (
              <option key={h} value={h}>{h}{t('시간 사용')}</option>
            ))}
          </select>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="leaveformsection-input-3" className="text-xs text-gray-400 font-bold block mb-1">{t('시작일 *')}</label>
          <input id="leaveformsection-input-3"
            required
            type="date"
            value={startDate}
            onChange={e => setStartDate(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white"
          />
        </div>
        {leaveType !== 'ANNUAL_HOUR' && (
          <div>
            <label htmlFor="leaveformsection-input-4" className="text-xs text-gray-400 font-bold block mb-1">{t('종료일')}</label>
            <input id="leaveformsection-input-4"
              type="date"
              value={endDate}
              onChange={e => setEndDate(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white"
            />
          </div>
        )}
      </div>

      <div>
        <label htmlFor="leaveformsection-textarea-5" className="text-xs text-gray-400 font-bold block mb-1">{t('휴가 사유')}</label>
        <textarea id="leaveformsection-textarea-5"
          value={reason}
          onChange={e => setReason(e.target.value)}
          placeholder={t('예: 개인 사정 및 가사로 인한 휴가 사용')}
          className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-xs bg-transparent text-gray-800 dark:text-white focus:outline-none min-h-16"
        />
      </div>
    </div>
  );
}
