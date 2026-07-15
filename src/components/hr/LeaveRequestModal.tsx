"use client";

import React, { useState } from 'react';
import { X } from 'lucide-react';
import { toast } from 'sonner';

interface LeaveRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: any) => Promise<void>;
  defaultEmployeeName?: string;
}

export default function LeaveRequestModal({
  isOpen,
  onClose,
  onSubmit,
  defaultEmployeeName = "",
}: LeaveRequestModalProps) {
  const [employeeName, setEmployeeName] = useState(defaultEmployeeName);
  const [type, setType] = useState("연차");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [reason, setReason] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employeeName.trim() || !startDate) {
      toast.error("신청자명과 휴가 시작일을 정확하게 입력해주세요.");
      return;
    }

    try {
      await onSubmit({
        employee_name: employeeName,
        type,
        start_date: startDate,
        end_date: endDate || startDate, // 종료일이 없으면 시작일과 동일하게 처리
        reason
      });
      onClose();
      // 초기화
      setStartDate("");
      setEndDate("");
      setReason("");
    } catch (err) {
      toast.error("휴가 신청에 실패했습니다.");
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 animate-in fade-in">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-md border border-gray-200 dark:border-neutral-800 overflow-hidden">
        <div className="flex items-center justify-between p-5 border-b dark:border-neutral-850">
          <h2 className="font-extrabold text-lg text-gray-900 dark:text-white flex items-center gap-2">
            📅 연차 및 휴가 신청 등록
          </h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* 신청자명 */}
          <div>
            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">신청자명 *</label>
            <input
              required
              type="text"
              value={employeeName}
              onChange={(e) => setEmployeeName(e.target.value)}
              placeholder="본인 또는 신청 직원 이름 입력"
              className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {/* 휴가 구분 */}
          <div>
            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">휴가 구분</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value)}
              className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-900 text-gray-800 dark:text-white"
            >
              {['연차', '반차(오전)', '반차(오후)', '병가', '경조사', '공가'].map(t => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>

          {/* 시작일 및 종료일 */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-sm font-medium text-gray-700 dark:text-gray-300">시작일 *</label>
              <input
                required
                type="date"
                value={startDate}
                onChange={e => setStartDate(e.target.value)}
                className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white"
              />
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 dark:text-gray-300">종료일</label>
              <input
                type="date"
                value={endDate}
                onChange={e => setEndDate(e.target.value)}
                className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white"
              />
            </div>
          </div>

          {/* 사유 */}
          <div>
            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">상세 사유</label>
            <input
              type="text"
              value={reason}
              onChange={e => setReason(e.target.value)}
              placeholder="예: 개인 사정으로 인한 연차 사용"
              className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white"
            />
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm font-bold text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-neutral-800 transition"
            >
              취소
            </button>
            <button
              type="submit"
              className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold shadow-md shadow-indigo-500/20 transition"
            >
              신청 등록
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
