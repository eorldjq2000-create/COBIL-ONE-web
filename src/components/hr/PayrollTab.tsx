"use client";

import React from 'react';
import { Building2, ChevronUp, ChevronDown } from 'lucide-react';
import { DEFAULT_BRANCH } from '@/hooks/useHrDashboard';
import { useLanguage } from "@/contexts/LanguageContext";

interface PayrollTabProps {
  allStaff: any[];
  payrolls: any[];
  employeeAttStats: Record<string, any>;
  payrollSettings: any;
  payrollFilterMonth: string;
  setPayrollFilterMonth: (month: string) => void;
  payday: string;
  setPayday: (day: string) => void;
  checkedBranches: string[];
  setCheckedBranches: React.Dispatch<React.SetStateAction<string[]>>;
  uniqueBranches: string[];
  visibleBranches: string[];
  expandedBranches: Record<string, boolean>;
  toggleBranch: (branch: string) => void;
  canViewAllPayroll: boolean;
  handleSavePayday: (e: React.FocusEvent<HTMLInputElement>) => void;
  handleDownloadPayrollLedger: () => void;
  handleTogglePaid: (id: string, currentStatus: string) => void;
  setSelectedPayroll: (payroll: any) => void;
  setPayStubInitialEdit: (edit: boolean) => void;
  setShowPayStubViewer: (show: boolean) => void;
}

export default function PayrollTab({
  allStaff,
  payrolls,
  employeeAttStats,
  payrollSettings,
  payrollFilterMonth,
  setPayrollFilterMonth,
  payday,
  setPayday,
  checkedBranches,
  setCheckedBranches,
  uniqueBranches,
  visibleBranches,
  expandedBranches,
  toggleBranch,
  canViewAllPayroll,
  handleSavePayday,
  handleDownloadPayrollLedger,
  handleTogglePaid,
  setSelectedPayroll,
  setPayStubInitialEdit,
  setShowPayStubViewer,
}: PayrollTabProps) {
    const { t, formatCurrency } = useLanguage();
  const targetMonth = payrollFilterMonth || new Date().toISOString().slice(0, 7);
  const [year, month] = targetMonth.split('-').map(Number);
  const daysInMonth = new Date(year, month, 0).getDate();
  const firstDay = new Date(year, month - 1, 1).getDay();
  const calendarDays = Array.from({ length: daysInMonth }, (_, i) => i + 1);
  const blanks = Array.from({ length: firstDay }, (_, i) => i);

  const activeStaff = allStaff.filter(s => {
    const hasSaved = payrolls.some(p => p.month === targetMonth && (p.employee_uid === s.uid || p.employee_name === (s.user_name || s.name)));
    return s.work_type !== '퇴직자' || hasSaved;
  });

  const rows = activeStaff.map(staff => {
    const saved = payrolls.find(p => p.month === targetMonth && (p.employee_uid === staff.uid || p.employee_name === (staff.user_name || staff.name)));
    if (saved) {
      return { ...saved, isCalculated: false };
    }

    const pastPayrolls = payrolls.filter(p => p.employee_name === (staff.user_name || staff.name));
    const defaultBase = pastPayrolls.length > 0 ? Number(pastPayrolls[0].base_salary) : 2100000;
    
    const stats = employeeAttStats[staff.uid] || { workingDays: 0, totalWorkingHours: 0, overtimeHours: 0, extendedHours: 0, nightHours: 0, holidayHours: 0 };
    
    const mult = payrollSettings.isFiveOrMore !== false ? 1.5 : 1.0;
    const nightMult = payrollSettings.isFiveOrMore !== false ? 0.5 : 0;
    const hourlyWage = Math.floor(defaultBase / 209);
    
    const calculatedBonus = Math.floor(
      (stats.overtimeHours * hourlyWage * mult) +
      (stats.extendedHours * hourlyWage * mult) +
      (stats.nightHours * hourlyWage * nightMult) +
      (stats.holidayHours * hourlyWage * mult)
    );
    
    const taxable = defaultBase + calculatedBonus;
    const pension = Math.floor(taxable * (payrollSettings.nationalPension / 100) / 10) * 10;
    const health = Math.floor(taxable * (payrollSettings.healthInsurance / 100) / 10) * 10;
    const longTermCare = Math.floor(health * (payrollSettings.longTermCare / 100) / 10) * 10;
    const employment = Math.floor(taxable * (payrollSettings.employmentInsurance / 100) / 10) * 10;
    const incomeTax = Math.floor(taxable * (payrollSettings.incomeTaxRate / 100) / 10) * 10;
    const localTax = Math.floor(incomeTax * (payrollSettings.localTaxRate / 100) / 10) * 10;
    const totalDeduction = pension + health + longTermCare + employment + incomeTax + localTax;
    const netPay = taxable - totalDeduction;

    return {
      id: 'calc-' + staff.uid,
      employee_uid: staff.uid,
      employee_name: staff.user_name || staff.name,
      branch: staff.branch || DEFAULT_BRANCH,
      work_type: staff.work_type || '근무자',
      rank: staff.rank || '사원',
      base_salary: defaultBase,
      bonus: calculatedBonus,
      deduction: totalDeduction,
      net_pay: netPay,
      month: targetMonth,
      status: 'UNPAID',
      memo: '근태/시급 자동 계산 추천값',
      isCalculated: true,
      working_days: stats.workingDays,
      total_working_hours: stats.totalWorkingHours,
      overtime_hours: stats.overtimeHours,
      extended_hours: stats.extendedHours,
      night_hours: stats.nightHours,
      holiday_hours: stats.holidayHours,
      hourly_wage: hourlyWage
    };
  });

  const directPayrolls = payrolls.filter(p => p.month === targetMonth && p.employee_uid && p.employee_uid.startsWith('ext-'));
  const allCalculatedAndSavedRows = [...rows, ...directPayrolls];
  const filteredRows = allCalculatedAndSavedRows.filter(r => checkedBranches.includes(r.branch));

  return (
    <div className="space-y-6">
      {payday && new Date().getDate() === Number(payday) && (
        <div className="bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400 p-4 rounded-xl border border-blue-100 dark:border-blue-900 flex items-center gap-3">
          <span className="text-xl">🔔</span>
          <span className="font-bold">{t('오늘은 우리 회사 급여일(')}{payday}{t('일)입니다! 미지급 급여 명세를 확인하세요.')}</span>
        </div>
      )}

      <div className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 p-4 flex flex-wrap items-center gap-4 justify-between">
        <div className="flex items-center gap-2">
          <label className="text-sm text-gray-500 font-semibold">{t('귀속월 조회:')}</label>
          <input type="month" value={targetMonth} onChange={e => setPayrollFilterMonth(e.target.value)} className="px-3 py-1.5 border border-gray-300 dark:border-neutral-700 rounded-md text-sm bg-transparent font-semibold" />
        </div>

        <div className="flex items-center gap-3">
          {canViewAllPayroll && (
            <div className="flex items-center gap-2 text-sm text-gray-500 mr-2">
              <span>{t('급여일: 매월')}</span>
              <input type="number" min="1" max="31" value={payday} onChange={e => setPayday(e.target.value)} onBlur={handleSavePayday} placeholder={t('일')} className="w-12 px-2 py-1 border border-gray-300 dark:border-neutral-700 rounded bg-transparent text-center font-bold" />
              <span>{t('일')}</span>
            </div>
          )}
          <button type="button" onClick={handleDownloadPayrollLedger} className="px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white font-semibold text-xs rounded-md transition shadow-sm font-bold">
            {t('📥 지점별 급여대장 엑셀 다운로드')}</button>
        </div>
      </div>

      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b dark:border-neutral-800 pb-3">
          <h3 className="font-bold text-gray-800 dark:text-gray-100 flex items-center gap-2">
            📅 {year}{t('년')}{month}{t('월 급여 지급 달력')}</h3>
          <span className="text-xs text-gray-400">
            {t('* 설정된 급여일(')}{payday || 15}{t('일)에 지급 대상자가 자동 정렬되며, 알바/프리랜서의 작업 기간이 달력에 자동 매핑됩니다.')}</span>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-gray-500 mb-1">
          <div className="text-red-500">{t('일')}</div>
          <div>{t('월')}</div>
          <div>{t('화')}</div>
          <div>{t('수')}</div>
          <div>{t('목')}</div>
          <div>{t('금')}</div>
          <div className="text-blue-500">{t('토')}</div>
        </div>

        <div className="grid grid-cols-7 gap-1">
          {blanks.map(b => (
            <div key={'blank-' + b} className="h-28 bg-gray-50/50 dark:bg-neutral-800/10 border border-gray-100 dark:border-neutral-800 rounded-lg"></div>
          ))}
          {calendarDays.map(d => {
            const dateStr = year + '-' + String(month).padStart(2, '0') + '-' + String(d).padStart(2, '0');
            const isPayDay = d === Number(payday || 15);
            const isToday = new Date().getDate() === d && new Date().getMonth() + 1 === month && new Date().getFullYear() === year;

            const dayPayrolls = filteredRows.filter(r => isPayDay && (r.work_type === '근무자' || r.work_type === '퇴직자'));
            const activePartTimes = filteredRows.filter(r => r.start_date && r.end_date && r.start_date <= dateStr && r.end_date >= dateStr && (r.work_type === '알바' || r.work_type === '프리랜서'));

            return (
              <div key={d} className={'h-28 p-1 border rounded-lg flex flex-col justify-between overflow-y-auto ' + (isToday ? 'border-indigo-500 bg-indigo-50/10' : 'border-gray-100 dark:border-neutral-800') + (isPayDay ? ' bg-yellow-50/10' : '')}>
                <div className="flex justify-between items-center">
                  <span className={'text-xs font-bold ' + (new Date(year, month - 1, d).getDay() === 0 ? 'text-red-500' : new Date(year, month - 1, d).getDay() === 6 ? 'text-blue-500' : 'text-gray-700 dark:text-gray-300')}>
                    {d}
                  </span>
                  {isPayDay && <span className="text-[10px] bg-yellow-100 dark:bg-yellow-900/30 text-yellow-800 dark:text-yellow-400 px-1 rounded font-bold">{t('급여일')}</span>}
                </div>

                <div className="flex-1 mt-1 space-y-0.5 overflow-y-auto">
                  {dayPayrolls.map(p => (
                    <div
                      key={p.id}
                      onClick={() => { setSelectedPayroll(p); setPayStubInitialEdit(false); setShowPayStubViewer(true); }}
                      className={'px-1 py-0.5 rounded text-[9px] truncate cursor-pointer hover:opacity-80 transition font-bold ' + (p.status === 'PAID' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800')}
                    >
                      {p.status === 'PAID' ? '✅' : '⚠️'} {p.employee_name} ({Math.floor(p.net_pay / 10000)}{t('만)')}</div>
                  ))}

                  {activePartTimes.map(p => (
                    <div
                      key={p.id}
                      onClick={() => { setSelectedPayroll(p); setPayStubInitialEdit(false); setShowPayStubViewer(true); }}
                      className={'px-1 py-0.5 rounded text-[8px] truncate cursor-pointer hover:opacity-80 transition font-medium ' + (p.work_type === '알바' ? 'bg-orange-100 text-orange-800 border-l-2 border-orange-500' : 'bg-purple-100 text-purple-800 border-l-2 border-purple-500')}
                    >
                      🚧 {p.employee_name} ({p.work_type === '알바' ? '알바' : '프리'})
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-4 bg-gray-50 dark:bg-neutral-800/40 p-3 rounded-lg border border-gray-100 dark:border-neutral-800">
          <span className="text-xs font-bold text-gray-500">{t('지점별 필터:')}</span>
          <div className="flex flex-wrap items-center gap-3">
            {uniqueBranches.map(b => (
              <label key={b} className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={checkedBranches.includes(b)}
                  onChange={() => {
                    setCheckedBranches(prev => 
                      prev.includes(b) ? prev.filter(x => x !== b) : [...prev, b]
                    );
                  }}
                  className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>{b}</span>
              </label>
            ))}
          </div>
          <span className="text-[10px] text-gray-400 ml-auto">
            {t('* 체크 해제된 지점 직원의 급여 일정 및 작업 기간은 달력에서 숨겨집니다.')}</span>
        </div>
      </div>

      {visibleBranches.map(branch => {
        const branchStaffRows = filteredRows.filter(r => r.branch === branch);
        const totalPaidNet = branchStaffRows.filter(r => r.status === 'PAID').reduce((sum, r) => sum + (r.net_pay || 0), 0);
        const workTypes = ['근무자', '알바', '프리랜서', '퇴직자'];

        return (
          <div key={branch} className="border border-gray-200 dark:border-neutral-800 rounded-xl overflow-hidden">
            <button
              onClick={() => toggleBranch(branch)}
              className="w-full flex items-center justify-between p-4 bg-gray-50 dark:bg-neutral-950 hover:bg-gray-100 dark:hover:bg-neutral-900 transition-colors"
            >
              <div className="flex items-center gap-3">
                <Building2 className="w-4 h-4 text-indigo-500" />
                <span className="font-bold text-gray-800 dark:text-gray-100">{branch}</span>
                <span className="px-2 py-0.5 bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 text-xs font-semibold rounded-full">{branchStaffRows.length}{t('건')}</span>
              </div>
              {expandedBranches[branch] !== false ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
            </button>

            {expandedBranches[branch] !== false && (
              <div>
                {branchStaffRows.length > 0 && totalPaidNet > 0 && (
                  <div className="px-4 py-2 bg-indigo-50 dark:bg-indigo-900/10 border-b dark:border-neutral-800 text-sm text-indigo-700 dark:text-indigo-300 font-semibold">
                    {t('이 지점 지급완료 합계:')}{formatCurrency(totalPaidNet)}</div>
                )}
                <div className="p-4 space-y-6">
                  {branchStaffRows.length === 0 ? (
                    <div className="py-6 text-center text-gray-400">{t('선택된 필터 기준 이 지점의 급여 대상 직원이나 명세가 없습니다.')}</div>
                  ) : (
                    workTypes.map(wt => {
                      const typeRows = branchStaffRows.filter(r => r.work_type === wt);
                      if (typeRows.length === 0) return null;
                      return (
                        <div key={wt} className="space-y-2">
                          <h4 className="font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-2">
                            <span className="w-1.5 h-4 bg-indigo-500 rounded-full"></span>
                            {wt} <span className="text-xs text-gray-400 font-normal">({typeRows.length})</span>
                          </h4>
                          <div className="border border-gray-100 dark:border-neutral-800 rounded-lg overflow-hidden font-medium">
                            <table className="w-full text-sm">
                              <thead className="bg-gray-50 dark:bg-neutral-800 text-xs uppercase text-gray-500">
                                <tr>
                                  <th className="px-4 py-2 text-left">{t('이름')}</th>
                                  <th className="px-4 py-2 text-center">{t('상태')}</th>
                                  <th className="px-4 py-2 text-right">{t('기본급')}</th>
                                  <th className="px-4 py-2 text-right">{t('성과/수당')}</th>
                                  <th className="px-4 py-2 text-right">{t('공제액')}</th>
                                  <th className="px-4 py-2 text-right">{t('실수령액')}</th>
                                  <th className="px-4 py-2 text-center">{t('비고 (구분)')}</th>
                                  <th className="px-4 py-2 text-center">{t('액션')}</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-gray-100 dark:divide-neutral-800">
                                {typeRows.map(p => (
                                  <tr key={p.id} className="hover:bg-gray-50 dark:hover:bg-neutral-800/50">
                                    <td className="px-4 py-2 font-medium">
                                      {p.employee_name} <span className="text-xs text-gray-400">{p.rank}</span>
                                    </td>
                                    <td className="px-4 py-2 text-center">
                                      {p.isCalculated ? (
                                        <span className="px-1.5 py-0.5 bg-yellow-100 text-yellow-800 text-[10px] rounded font-semibold">{t('자동추천(미확정)')}</span>
                                      ) : (
                                        <span className="px-1.5 py-0.5 bg-blue-100 text-blue-800 text-[10px] rounded font-semibold font-bold">{t('저장됨')}</span>
                                      )}
                                    </td>
                                    <td className="px-4 py-2 text-right">{p.base_salary ? formatCurrency(p.base_salary) : "" }</td>
                                    <td className="px-4 py-2 text-right text-blue-600 font-semibold font-bold">+{p.bonus ? formatCurrency(p.bonus) : ""}</td>
                                    <td className="px-4 py-2 text-right text-red-500">-{p.deduction ? formatCurrency(p.deduction) : ""}</td>
                                    <td className="px-4 py-2 text-right font-bold text-indigo-600 font-bold">{p.net_pay ? formatCurrency(p.net_pay) : ""}</td>
                                    <td className="px-4 py-2 text-center text-xs text-gray-400 truncate max-w-[120px]" title={p.memo}>{p.memo}</td>
                                    <td className="px-4 py-2 text-center flex items-center justify-center gap-1.5">
                                      <button onClick={() => { setSelectedPayroll(p); setPayStubInitialEdit(false); setShowPayStubViewer(true); }} className="px-2.5 py-1 bg-blue-50 text-blue-600 border border-blue-200 hover:bg-blue-100 rounded text-xs font-semibold transition shadow-sm font-semibold">{t('명세서')}</button>
                                      {canViewAllPayroll && !p.isCalculated && (
                                        <button onClick={() => handleTogglePaid(p.id, p.status)} className={'px-2.5 py-1 rounded text-xs font-semibold hover:opacity-80 transition shadow-sm ' + (p.status === 'PAID' ? 'bg-green-100 text-green-700 border border-green-200' : 'bg-gray-100 text-gray-500 border border-gray-200')}>{p.status === 'PAID' ? '지급완료' : '미지급'}</button>
                                      )}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
