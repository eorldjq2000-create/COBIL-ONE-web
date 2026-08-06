"use client";

import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from "@/contexts/LanguageContext";

interface LeaveRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: any) => Promise<void>;
  defaultEmployeeName?: string;
}

const LEAVE_TYPES = [
  { id: '연차', label: '연차 (일 단위)' },
  { id: '시간연차', label: '시간 단위 연차 (2027.6.10 시행)' },
  { id: '반차(오전)', label: '반차 (오전 - 4시간)' },
  { id: '반차(오후)', label: '반차 (오후 - 4시간)' },
  { id: '단기육아휴직', label: '단기 육아휴직 (2026.8.20 시행)' },
  { id: '배우자출산휴가', label: '배우자 출산전후휴가 (2026.9.18 시행)' },
  { id: '배우자유산사산휴가', label: '배우자 유산·사산휴가 (2026.9.18 시행)' },
  { id: '난임치료휴가', label: '난임치료휴가 (2026.11.27 시행)' },
  { id: '병가', label: '병가' },
  { id: '경조사', label: '경조사' },
  { id: '공가', label: '공가' }
];

export default function LeaveRequestModal({
  isOpen,
  onClose,
  onSubmit,
  defaultEmployeeName = "",
}: LeaveRequestModalProps) {
    const { t } = useLanguage();
  const [employeeName, setEmployeeName] = useState(defaultEmployeeName);
  const [type, setType] = useState("연차");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [reason, setReason] = useState("");
  const [leaveHours, setLeaveHours] = useState("1"); // 시간 연차용 기본 1시간
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setEmployeeName(defaultEmployeeName);
    }
  }, [isOpen, defaultEmployeeName]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employeeName.trim() || !startDate) {
      toast.error("신청자명과 휴가 시작일을 정확하게 입력해주세요.");
      return;
    }

    if (isSubmitting) return;
    setIsSubmitting(true);

    try {
      const isHourLeave = type === '시간연차';
      const isHalfLeave = type.startsWith('반차');
      // 시간 계산: 시간연차는 지정된 시간, 반차는 4시간, 일반 휴가는 8시간
      const calculatedHours = isHourLeave ? Number(leaveHours) : (isHalfLeave ? 4 : 8);

      await onSubmit({
        employee_name: employeeName,
        type,
        start_date: startDate,
        end_date: isHourLeave ? startDate : (endDate || startDate), // 시간연차는 당일 소진
        reason: reason || '',
        leave_hours: calculatedHours
      });
      onClose();
      // 초기화
      setStartDate("");
      setEndDate("");
      setReason("");
      setLeaveHours("1");
    } catch (err) {
      toast.error("휴가 신청에 실패했습니다.");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 animate-in fade-in">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-md border border-gray-200 dark:border-neutral-800 overflow-hidden">
        <div className="flex items-center justify-between p-5 border-b dark:border-neutral-850">
          <h2 className="font-extrabold text-lg text-gray-900 dark:text-white flex items-center gap-2">
            {t('📅 연차 및 특별 휴가 신청 등록')}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[75vh] overflow-y-auto custom-scrollbar">
          {/* 신청자명 */}
          <div>
            <label className="text-xs text-gray-400 font-bold block mb-1">{t('신청자명 *')}</label>
            <input
              required
              type="text"
              value={employeeName}
              onChange={(e) => setEmployeeName(e.target.value)}
              placeholder={t('본인 또는 신청 직원 이름 입력')}
              className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white focus:outline-none"
            />
          </div>

          {/* 휴가 구분 */}
          <div>
            <label className="text-xs text-gray-400 font-bold block mb-1">{t('휴가 종류 및 분류 *')}</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-900 text-gray-800 dark:text-white"
            >
              {LEAVE_TYPES.map(l => (
                <option key={l.id} value={l.id}>{l.label}</option>
              ))}
            </select>
          </div>

          {/* 시간 단위 연차 시 시간선택기 동적 표출 */}
          {type === '시간연차' && (
            <div className="animate-in slide-in-from-top-1">
              <label className="text-xs text-indigo-650 dark:text-indigo-400 font-bold block mb-1">
                {t('⏱️ 연차 사용 시간')}</label>
              <select
                value={leaveHours}
                onChange={e => setLeaveHours(e.target.value)}
                className="w-full px-3 py-2 border border-indigo-300 dark:border-indigo-800 rounded-lg text-sm bg-white dark:bg-neutral-900 text-indigo-600 dark:text-indigo-455 font-black"
              >
                {[1, 2, 3, 4, 5, 6, 7, 8].map(h => (
                  <option key={h} value={h}>{h}{t('시간 사용')}</option>
                ))}
              </select>
            </div>
          )}

          {/* 시작일 및 종료일 */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-gray-400 font-bold block mb-1">{t('시작일 *')}</label>
              <input
                required
                type="date"
                value={startDate}
                onChange={e => setStartDate(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white"
              />
            </div>
            {type !== '시간연차' && (
              <div>
                <label className="text-xs text-gray-400 font-bold block mb-1">{t('종료일')}</label>
                <input
                  type="date"
                  value={endDate}
                  onChange={e => setEndDate(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white"
                />
              </div>
            )}
          </div>

          {/* 사유 */}
          <div>
            <label className="text-xs text-gray-400 font-bold block mb-1">{t('상세 사유')}</label>
            <input
              type="text"
              value={reason}
              onChange={e => setReason(e.target.value)}
              placeholder={t('예: 개인 소정 사유로 인한 휴가 청구')}
              className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white"
            />
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="flex-1 py-2.5 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm font-bold text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-neutral-800 transition disabled:opacity-50"
            >
              {t('취소')}</button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold shadow-md shadow-indigo-500/20 transition disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {isSubmitting ? "처리 중..." : t('휴가 신청')}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
