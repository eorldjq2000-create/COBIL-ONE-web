"use client";

import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { toast } from 'sonner';
import { PayrollSettings, defaultPayrollSettings } from '@/components/PayrollSettingsModal';
import { useLanguage } from "@/contexts/LanguageContext";

interface AlbaFreePayrollModalProps {
  isOpen: boolean;
  onClose: () => void;
  allStaff?: any[];
  payrollSettings?: PayrollSettings;
  onSubmit?: (data: any) => Promise<void>;
}

export default function AlbaFreePayrollModal({
  isOpen,
  onClose,
  allStaff = [],
  payrollSettings = defaultPayrollSettings,
  onSubmit = async () => {},
}: AlbaFreePayrollModalProps) {
    const { t, formatCurrency } = useLanguage();
  const [employeeUid, setEmployeeUid] = useState("");
  const [employeeName, setEmployeeName] = useState("");
  const [jobStartDate, setJobStartDate] = useState("");
  const [jobEndDate, setJobEndDate] = useState("");
  const [workingDays, setWorkingDays] = useState("");
  const [totalWorkingHours, setTotalWorkingHours] = useState("");
  const [wageRate, setWageRate] = useState("");
  const [taxType, setTaxType] = useState("FREELANCER_3_3");
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [baseSalary, setBaseSalary] = useState("0");
  const [bonus, setBonus] = useState("0");
  const [deduction, setDeduction] = useState("0");
  const [memo, setMemo] = useState("");
  const [isDirectInput, setIsDirectInput] = useState(false);
  const [payCalcType, setPayCalcType] = useState("DAILY"); // 'DAILY' | 'HOURLY'
  const [isSubmitting, setIsSubmitting] = useState(false);

  // 1. 직원 선택 시 자동 이름 설정
  const handleStaffChange = (uid: string) => {
    setEmployeeUid(uid);
    if (uid === "direct") {
      setIsDirectInput(true);
      setEmployeeName("");
    } else {
      setIsDirectInput(false);
      const staff = allStaff.find(s => s.uid === uid);
      setEmployeeName(staff ? staff.user_name : "");
    }
  };

  // 2. 작업 기간 설정 시 근무일수 자동 계산
  useEffect(() => {
    if (jobStartDate && jobEndDate) {
      const start = new Date(jobStartDate);
      const end = new Date(jobEndDate);
      const diffTime = Math.abs(end.getTime() - start.getTime());
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
      setWorkingDays(String(diffDays));
    }
  }, [jobStartDate, jobEndDate]);

  // 3. 일당/시당/원천세 계산 로직
  useEffect(() => {
    const days = Number(workingDays || 0);
    const hours = Number(totalWorkingHours || 0);
    const rate = Number(wageRate || 0);
    
    let calculatedBase = 0;
    if (payCalcType === "DAILY") {
      calculatedBase = days * rate;
    } else {
      calculatedBase = hours * rate;
    }

    let calculatedDeduction = 0;
    if (taxType === "FREELANCER_3_3") {
      calculatedDeduction = Math.floor(calculatedBase * 0.033);
    } else if (taxType === "PART_TIME_EMPLOYMENT") {
      const rate4 = ((payrollSettings?.nationalPension || 4.5) + (payrollSettings?.healthInsurance || 3.545) + (payrollSettings?.employmentInsurance || 0.9)) / 100;
      calculatedDeduction = Math.floor(calculatedBase * rate4);
    } else {
      calculatedDeduction = 0;
    }

    setBaseSalary(String(calculatedBase));
    setDeduction(String(calculatedDeduction));
  }, [workingDays, totalWorkingHours, wageRate, taxType, payCalcType, payrollSettings]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employeeName.trim() || !baseSalary || Number(baseSalary) <= 0) {
      toast.error("직원명과 정확한 수당 수치(금액)를 입력해주세요.");
      return;
    }

    if (isSubmitting) return;
    setIsSubmitting(true);

    try {
      await onSubmit({
        employee_uid: employeeUid === "direct" ? "" : employeeUid,
        employee_name: employeeName,
        month,
        base_salary: Number(baseSalary),
        bonus: Number(bonus || 0),
        deduction: Number(deduction || 0),
        memo,
        working_days: Number(workingDays || 0),
        total_working_hours: Number(totalWorkingHours || 0),
        wage_rate: Number(wageRate || 0),
        tax_type: taxType,
        start_date: jobStartDate,
        end_date: jobEndDate
      });
      onClose();
    } catch (err) {
      toast.error("수당 등록에 실패했습니다.");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 animate-in fade-in">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-lg border border-gray-200 dark:border-neutral-800 overflow-hidden">
        <div className="flex items-center justify-between p-5 border-b dark:border-neutral-850">
          <h2 className="font-extrabold text-lg text-gray-900 dark:text-white flex items-center gap-2">
            {t('💸 알바/프리 수당 추가 등록')}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[75vh] overflow-y-auto custom-scrollbar">
          {/* 대상 임직원 선택 */}
          <div>
            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">{t('지급 대상 임직원 *')}</label>
            <select
              required
              value={employeeUid}
              onChange={(e) => handleStaffChange(e.target.value)}
              className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-900 text-gray-800 dark:text-white focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">{t('-- 지급 대상 선택 --')}</option>
              {allStaff.map(s => (
                <option key={s.uid} value={s.uid}>{s.user_name} ({s.branch || '본사'} - {s.work_type || '근무자'})</option>
              ))}
              <option value="direct">{t('✍️ 외부 인원 직접 기입 (기타 프리랜서)')}</option>
            </select>
          </div>

          {/* 직접 기입 시 이름 입력 */}
          {isDirectInput && (
            <div>
              <label className="text-sm font-medium text-gray-700 dark:text-gray-300">{t('지급 대상자명 *')}</label>
              <input
                required
                type="text"
                value={employeeName}
                onChange={(e) => setEmployeeName(e.target.value)}
                placeholder={t('대상자 이름 입력')}
                className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white"
              />
            </div>
          )}

          {/* 정산 기준 선택 */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-gray-500">{t('정산 방식')}</label>
              <select
                value={payCalcType}
                onChange={e => setPayCalcType(e.target.value)}
                className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-900 text-gray-800 dark:text-white"
              >
                <option value="DAILY">{t('일당제 (근무일수 기준)')}</option>
                <option value="HOURLY">{t('시급제 (근무시간 기준)')}</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-gray-500">{t('단가 (일당/시급) *')}</label>
              <input
                required
                type="number"
                value={wageRate}
                onChange={e => setWageRate(e.target.value)}
                placeholder={t('단가 금액 입력')}
                className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white"
              />
            </div>
          </div>

          {/* 기간 및 일수/시간 입력 */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-gray-500">{t('근무 시작일')}</label>
              <input
                type="date"
                value={jobStartDate}
                onChange={e => setJobStartDate(e.target.value)}
                className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white"
              />
            </div>
            <div>
              <label className="text-xs text-gray-500">{t('근무 종료일')}</label>
              <input
                type="date"
                value={jobEndDate}
                onChange={e => setJobEndDate(e.target.value)}
                className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-gray-500">{t('총 근무일수')}</label>
              <input
                type="number"
                disabled={!!(jobStartDate && jobEndDate)}
                value={workingDays}
                onChange={e => setWorkingDays(e.target.value)}
                placeholder={t('자동 계산 또는 입력')}
                className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-gray-50 dark:bg-neutral-800 text-gray-800 dark:text-white"
              />
            </div>
            <div>
              <label className="text-xs text-gray-500">{t('총 근무시간 (시급제 필수)')}</label>
              <input
                type="number"
                required={payCalcType === "HOURLY"}
                value={totalWorkingHours}
                onChange={e => setTotalWorkingHours(e.target.value)}
                placeholder={t('예: 24 (시간)')}
                className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white"
              />
            </div>
          </div>

          {/* 원천징수/귀속월 */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-gray-500">{t('원천징수/공제 선택')}</label>
              <select
                value={taxType}
                onChange={e => setTaxType(e.target.value)}
                className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-900 text-gray-800 dark:text-white font-bold"
              >
                <option value="FREELANCER_3_3">{t('3.3% 사업소득세')}</option>
                <option value="FOUR_INSURANCES">{t('4대보험 요율 적용')}</option>
                <option value="NONE">{t('공제 없음 (100% 지급)')}</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-gray-500">{t('정산 귀속월 *')}</label>
              <input
                type="month"
                required
                value={month}
                onChange={e => setMonth(e.target.value)}
                className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white font-semibold"
              />
            </div>
          </div>

          {/* 추가 수당 */}
          <div>
            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">{t('기타 성과금 / 추가수당')}</label>
            <input
              type="number"
              value={bonus}
              onChange={e => setBonus(e.target.value)}
              placeholder={t('추가 수당 입력 (선택)')}
              className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white"
            />
          </div>

          {/* 세전/세후 정산 정보 요약 */}
          <div className="grid grid-cols-2 gap-3 bg-gray-50 dark:bg-neutral-800/50 p-4 rounded-xl border border-gray-100 dark:border-neutral-800">
            <div>
              <span className="text-xs text-gray-500">{t('총 지급액 (세전):')}</span>
              <div className="text-base font-black text-gray-800 dark:text-gray-200 mt-0.5">
                {formatCurrency((Number(baseSalary) + Number(bonus || 0)))}</div>
            </div>
            <div>
              <span className="text-xs text-gray-500">{t('원천징수 공제액:')}</span>
              <div className="text-base font-black text-red-500 mt-0.5">
                -{formatCurrency(Number(deduction || 0))}</div>
            </div>
          </div>

          <div>
            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">{t('비고 (메모)')}</label>
            <input
              type="text"
              value={memo}
              onChange={e => setMemo(e.target.value)}
              placeholder={t('예: 강남점 주말 땜빵 근무')}
              className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white"
            />
          </div>

          {baseSalary && (
            <div className="bg-indigo-50 dark:bg-indigo-950/40 rounded-xl p-4 text-center">
              <span className="text-xs text-indigo-700 dark:text-indigo-300 block mb-1">{t('실수령액 합계 (차인지급액)')}</span>
              <span className="text-xl font-black text-indigo-600 dark:text-indigo-400">
                {formatCurrency((Number(baseSalary) + Number(bonus || 0) - Number(deduction || 0)))}</span>
            </div>
          )}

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
              {isSubmitting ? "등록 중..." : t('수당 등록')}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
