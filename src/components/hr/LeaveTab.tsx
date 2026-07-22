"use client";

import React from 'react';
import { Building2, ChevronUp, ChevronDown } from 'lucide-react';
import LeaveSummaryCards from './LeaveSummaryCards';
import { useLanguage } from "@/contexts/LanguageContext";

interface LeaveTabProps {
  leaves: any[];
  leaveMonth: string;
  setLeaveMonth: (month: string) => void;
  uniqueBranches: string[];
  visibleBranches: string[];
  expandedBranches: Record<string, boolean>;
  toggleBranch: (branch: string) => void;
  branchFilter: string;
  setBranchFilter: (branch: string) => void;
  isDirectorOrAbove: boolean;
  effectiveBranchFilter: string;
}

// 두 날짜 사이의 일수 차이를 계산하는 헬퍼 함수
const getDaysDiff = (start: string, end: string) => {
  if (!start) return 0;
  if (!end) return 1;
  const s = new Date(start);
  const e = new Date(end);
  const diffTime = e.getTime() - s.getTime();
  if (diffTime < 0) return 1;
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  return diffDays + 1; // 시작일 포함
};

export default function LeaveTab({
  leaves,
  leaveMonth,
  setLeaveMonth,
  uniqueBranches,
  visibleBranches,
  expandedBranches,
  toggleBranch,
  branchFilter,
  setBranchFilter,
  isDirectorOrAbove,
  effectiveBranchFilter,
}: LeaveTabProps) {
    const { t } = useLanguage();
  const [year, month] = leaveMonth.split('-').map(Number);
  const daysInMonth = new Date(year, month, 0).getDate();
  const firstDay = new Date(year, month - 1, 1).getDay();
  const days = Array.from({ length: daysInMonth }, (_, i) => i + 1);
  const blanks = Array.from({ length: firstDay }, (_, i) => i);

  // --- 실시간 연차 및 병가 사용 통계 집계 ---
  const approvedLeaves = leaves.filter(l =>
    l.status === 'APPROVED' &&
    (!effectiveBranchFilter || l.branch === effectiveBranchFilter)
  );

  let usedHours = 0;
  let usedSickDays = 0;

  approvedLeaves.forEach(l => {
    const isSickLeave = l.type === '병가';
    const isHourLeave = l.type === '시간연차' || l.type.includes('시간');
    const isHalfLeave = l.type.startsWith('반차');
    // 연차 혹은 2026/2027 신설 특별휴가(단기 육아휴직, 배우자 출산휴가 등)
    const isAnnualOrSpecial = l.type.includes('연차') || 
                              l.type.includes('휴직') || 
                              l.type.includes('휴가') ||
                              l.type.includes('치료');

    const daysDiff = getDaysDiff(l.start_date, l.end_date);

    if (isSickLeave) {
      usedSickDays += daysDiff;
    } else if (isHourLeave) {
      usedHours += Number(l.leave_hours || 1);
    } else if (isHalfLeave) {
      usedHours += 4 * daysDiff; // 반차는 하루 4시간 기준
    } else if (isAnnualOrSpecial) {
      usedHours += 8 * daysDiff; // 일반 연차 및 특별휴가는 하루 8시간 기준
    }
  });

  // 해당 지점의 고유 사원수 추출하여 총 할당량 표시 (인당 기본 15일 = 120시간 기준)
  const uniqueStaff = Array.from(new Set(approvedLeaves.map(l => l.uid || l.employee_name)));
  const staffCount = uniqueStaff.length || 1;
  const totalAllocatedHours = staffCount * 120; // 15일 기본 부여

  return (
    <div className="space-y-6">
      {/* 캘린더 조작 및 지점/월 선택 필터 바 */}
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 p-4 rounded-2xl shadow-sm flex flex-wrap items-center justify-between gap-4 animate-in fade-in">
        <div className="flex items-center gap-3">
          {isDirectorOrAbove && uniqueBranches.length > 1 && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-gray-500">{t('🏢 지점 필터:')}</span>
              <select 
                value={branchFilter} 
                onChange={e => setBranchFilter(e.target.value)} 
                className="px-3 py-1.5 border border-gray-300 dark:border-neutral-700 rounded-xl text-xs bg-transparent text-gray-800 dark:text-white focus:outline-none"
              >
                <option value="">{t('전 지점 (달력 합산)')}</option>
                {uniqueBranches.map(b => <option key={b} value={b}>{b}</option>)}
              </select>
            </div>
          )}
        </div>

        <input 
          type="month" 
          value={leaveMonth} 
          onChange={e => setLeaveMonth(e.target.value)} 
          className="px-3 py-1.5 border border-gray-300 dark:border-neutral-700 rounded-xl text-xs bg-transparent text-gray-800 dark:text-white focus:outline-none ml-auto" 
        />
      </div>

      {/* 휴가/연차 사용량 요약 카드 대시보드 */}
      <LeaveSummaryCards
        totalAllocatedHours={totalAllocatedHours}
        usedHours={usedHours}
        usedSickDays={usedSickDays}
      />

      {/* 휴가 일정 달력 */}
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm">
        <h3 className="font-extrabold text-sm text-gray-800 dark:text-gray-200 mb-4">{t('📅 월간 휴가 일정 달력')}</h3>
        <div className="grid grid-cols-7 gap-px bg-gray-200 dark:bg-neutral-700 rounded-xl overflow-hidden font-bold border border-gray-200 dark:border-neutral-700">
          {['일', '월', '화', '수', '목', '금', '토'].map((d, idx) => (
            <div key={d} className={`bg-white dark:bg-neutral-900 text-center py-2.5 text-xs ${idx === 0 ? 'text-red-500' : idx === 6 ? 'text-blue-500' : 'text-gray-500'}`}>
              {d}
            </div>
          ))}
          {blanks.map(b => <div key={`b-${b}`} className="bg-gray-50/50 dark:bg-neutral-950/20 min-h-[85px] p-1" />)}
          {days.map(d => {
            const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            const dayLeaves = leaves.filter(l =>
              l.start_date <= dateStr && l.end_date >= dateStr &&
              l.status === 'APPROVED' &&
              (!effectiveBranchFilter || l.branch === effectiveBranchFilter)
            );
            const isToday = dateStr === new Date().toISOString().split('T')[0];
            return (
              <div key={d} className={`bg-white dark:bg-neutral-900 min-h-[85px] p-1.5 flex flex-col gap-1 border-r border-b border-gray-100 dark:border-neutral-800/50 ${isToday ? 'ring-2 ring-indigo-400 ring-inset' : ''}`}>
                <span className={`text-[10px] ${new Date(`${dateStr}T00:00:00`).getDay() === 0 ? 'text-red-500' : 'text-gray-500 dark:text-gray-400'}`}>
                  {d}
                </span>
                <div className="flex-1 overflow-y-auto max-h-[60px] custom-scrollbar space-y-0.5">
                  {dayLeaves.map(l => (
                    <div 
                      key={l.id} 
                      className="px-1.5 py-0.5 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-650 dark:text-indigo-400 rounded text-[9px] truncate font-bold border border-indigo-100/30"
                      title={`${l.employee_name} (${l.type}) - ${l.branch}`}
                    >
                      {l.employee_name}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 이번 달 상세 내역 */}
      <div className="space-y-3">
        <h3 className="font-extrabold text-sm text-gray-800 dark:text-gray-200">{t('📋 이번 달 휴가 신청 내역 (지점별 상세)')}</h3>
        {visibleBranches.map(branch => {
          const rows = leaves.filter(l => l.start_date.startsWith(leaveMonth) && l.branch === branch);
          return (
            <div key={branch} className="border border-gray-200 dark:border-neutral-800 rounded-2xl overflow-hidden shadow-sm">
              <button
                onClick={() => toggleBranch(branch)}
                className="w-full flex items-center justify-between p-4 bg-gray-50 dark:bg-neutral-950 hover:bg-gray-100 dark:hover:bg-neutral-900 transition-colors border-b dark:border-neutral-800"
              >
                <div className="flex items-center gap-3">
                  <Building2 className="w-4 h-4 text-indigo-500" />
                  <span className="font-extrabold text-xs text-gray-800 dark:text-gray-100">{branch}</span>
                  <span className="px-2.5 py-0.5 bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-350 text-[10px] font-black rounded-full">
                    {rows.length}{t('건')}</span>
                </div>
                {expandedBranches[branch] !== false ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
              </button>

              {expandedBranches[branch] !== false && (
                <ul className="divide-y divide-gray-100 dark:divide-neutral-800 bg-white dark:bg-neutral-900 font-bold text-xs">
                  {rows.length === 0 ? (
                    <li className="py-6 text-center text-gray-400">{t('이 지점의 휴가 신청 내역이 없습니다.')}</li>
                  ) : (
                    rows.map(l => (
                      <li key={l.id} className="flex items-center justify-between px-4 py-3 hover:bg-gray-50 dark:hover:bg-neutral-850/50 transition">
                        <span className="text-gray-700 dark:text-neutral-300">
                          <span className="font-extrabold text-neutral-900 dark:text-white">{l.employee_name}</span>{" "}
                          <span className="text-[10px] text-gray-450 font-normal">({l.rank || '사원'})</span> ·{" "}
                          <span className="text-indigo-650 dark:text-indigo-400">{l.type}</span>{" "}
                          <span className="font-mono text-gray-500">({l.start_date} ~ {l.end_date})</span>{" "}
                          {l.leave_hours && <span className="text-indigo-500 font-mono">[{l.leave_hours}{t('시간]')}</span>}{" "}
                          {l.reason && <span className="text-gray-405 font-medium block md:inline md:ml-1.5">- {l.reason}</span>}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          l.status === 'APPROVED' 
                            ? 'bg-green-100 text-green-700' 
                            : l.status === 'REJECTED' 
                              ? 'bg-red-100 text-red-650' 
                              : 'bg-yellow-100 text-yellow-750'
                        }`}>
                          {l.status === 'APPROVED' ? '승인완료' : l.status === 'REJECTED' ? '반려됨' : '결재 대기'}
                        </span>
                      </li>
                    ))
                  )}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
