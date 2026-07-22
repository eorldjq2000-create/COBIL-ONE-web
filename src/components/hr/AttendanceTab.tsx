"use client";

import React from 'react';
import { Building2, ChevronUp, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { DEFAULT_BRANCH } from '@/hooks/useHrDashboard';
import { useLanguage } from "@/contexts/LanguageContext";

interface AttendanceTabProps {
  attendances: any[];
  allStaff: any[];
  uniqueBranches: string[];
  expandedBranches: Record<string, boolean>;
  visibleBranches: string[];
  attendanceFilterDate: string;
  setAttendanceFilterDate: (date: string) => void;
  branchFilter: string;
  setBranchFilter: (branch: string) => void;
  isDirectorOrAbove: boolean;
  loading: boolean;
  toggleBranch: (branch: string) => void;
}

export default function AttendanceTab({
  attendances,
  allStaff,
  uniqueBranches,
  expandedBranches,
  visibleBranches,
  attendanceFilterDate,
  setAttendanceFilterDate,
  branchFilter,
  setBranchFilter,
  isDirectorOrAbove,
  loading,
  toggleBranch,
}: AttendanceTabProps) {
    const { t } = useLanguage();
  
  const dateAttendances = attendanceFilterDate 
    ? attendances.filter(a => {
        if (a.date === attendanceFilterDate) return true;
        
        // 새벽 퇴근(익일) 또는 미퇴근인 경우, 다음 날(오늘)에도 표시되도록 수정
        const filterDateObj = new Date(attendanceFilterDate);
        const aDateObj = new Date(a.date);
        const diffDays = (filterDateObj.getTime() - aDateObj.getTime()) / (1000 * 3600 * 24);
        
        if (diffDays === 1) {
          if (!a.check_out) return true;
          
          if (a.check_in && a.check_out) {
            const [inH, inM] = a.check_in.split(':').map(Number);
            const [outH, outM] = a.check_out.split(':').map(Number);
            // 체크아웃 시간이 체크인 시간보다 작으면 자정(24시)을 넘긴 것으로 간주
            if ((outH * 60 + outM) < (inH * 60 + inM)) return true;
          }
        }
        return false;
      })
    : attendances;

  const changeDateByDays = (days: number) => {
    if (!attendanceFilterDate) return;
    const d = new Date(attendanceFilterDate);
    d.setDate(d.getDate() + days);
    setAttendanceFilterDate(d.toISOString().split('T')[0]);
  };
  
  const goToToday = () => {
    const now = new Date();
    const nowKST = new Date(now.getTime() + (9 * 60 * 60 * 1000));
    setAttendanceFilterDate(nowKST.toISOString().split('T')[0]);
  };

  const handleTimelineDragStart = (e: React.MouseEvent | React.TouchEvent) => {
    const target = e.currentTarget as HTMLDivElement;
    target.dataset.isDragging = 'true';
    const pageX = 'touches' in e ? e.touches[0].pageX : (e as React.MouseEvent).pageX;
    target.dataset.startX = pageX.toString();
    target.dataset.scrollLeft = target.scrollLeft.toString();
  };

  const handleTimelineDragEnd = (e: React.MouseEvent | React.TouchEvent) => { 
    const target = e.currentTarget as HTMLDivElement;
    target.dataset.isDragging = 'false'; 
  };

  const handleTimelineDragMove = (e: React.MouseEvent | React.TouchEvent) => {
    const target = e.currentTarget as HTMLDivElement;
    if (target.dataset.isDragging !== 'true') return;
    const pageX = 'touches' in e ? e.touches[0].pageX : (e as React.MouseEvent).pageX;
    const startX = parseFloat(target.dataset.startX || '0');
    const scrollLeft = parseFloat(target.dataset.scrollLeft || '0');
    const walk = (startX - pageX) * 1.2;
    target.scrollLeft = scrollLeft + walk;
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 p-4 flex flex-wrap items-center shadow-sm">
        <div className="flex-1">
          {isDirectorOrAbove && uniqueBranches.length > 1 && (
            <select value={branchFilter} onChange={e => setBranchFilter(e.target.value)} className="px-3 py-1.5 border border-gray-300 dark:border-neutral-700 rounded-md text-sm bg-transparent font-medium">
              <option value="">{t('전 지점 통합 (부서별)')}</option>
              {uniqueBranches.map(b => <option key={b} value={b}>{b}</option>)}
            </select>
          )}
        </div>
        
        <div className="flex-1 flex justify-center">
          <div className="flex items-center bg-gray-50 dark:bg-neutral-800/50 rounded-lg p-1 border border-gray-200 dark:border-neutral-700 shadow-inner">
            <button 
              type="button"
              onClick={() => changeDateByDays(-1)}
              className="p-1.5 rounded hover:bg-white dark:hover:bg-neutral-700 hover:shadow-sm text-gray-600 dark:text-gray-300 transition-all cursor-pointer"
              title={t('이전 날짜')}
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            
            <div className="px-3 flex items-center">
              <input 
                type="date" 
                value={attendanceFilterDate} 
                onChange={e => setAttendanceFilterDate(e.target.value)} 
                className="bg-transparent border-none p-0 text-center font-bold text-gray-800 dark:text-gray-100 focus:ring-0 text-[15px] w-[130px] cursor-pointer" 
              />
            </div>

            <button 
              type="button"
              onClick={() => changeDateByDays(1)}
              className="p-1.5 rounded hover:bg-white dark:hover:bg-neutral-700 hover:shadow-sm text-gray-600 dark:text-gray-300 transition-all cursor-pointer"
              title={t('다음 날짜')}
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 flex justify-end">
          <button 
            type="button"
            onClick={goToToday} 
            className="px-4 py-1.5 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 font-semibold text-sm rounded-md border border-indigo-100 dark:border-indigo-800/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors shadow-sm"
          >
            {t('오늘 (Today)')}</button>
        </div>
      </div>

      {loading ? (
        <div className="py-12 text-center text-gray-400">{t('로딩 중...')}</div>
      ) : (
        <div className="space-y-3">
          {visibleBranches.map(branch => {
            const branchStaff = allStaff.filter(s => s.branch === branch);
            const workTypes = ['근무자', '알바', '프리랜서', '퇴직자'];
            const isExpanded = expandedBranches[branch] !== false;
            
            const START_HOUR = 0;
            const END_HOUR = 24;
            const TOTAL_MINUTES = (END_HOUR - START_HOUR) * 60;

            const timeToPercent = (timeStr: string) => {
              if (!timeStr) return 0;
              const [h, m] = timeStr.split(':').map(Number);
              const mins = (h * 60 + m) - (START_HOUR * 60);
              const clamped = Math.max(0, Math.min(mins, TOTAL_MINUTES));
              return (clamped / TOTAL_MINUTES) * 100;
            };

            return (
              <div key={branch} className="border border-gray-200 dark:border-neutral-800 rounded-xl overflow-hidden">
                <button
                  onClick={() => toggleBranch(branch)}
                  className="w-full flex items-center justify-between p-4 bg-gray-50 dark:bg-neutral-950 hover:bg-gray-100 dark:hover:bg-neutral-900 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <Building2 className="w-4 h-4 text-indigo-500" />
                    <span className="font-bold text-gray-800 dark:text-gray-100">{branch}</span>
                    <span className="px-2 py-0.5 bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 text-xs font-semibold rounded-full">{branchStaff.length}{t('건')}</span>
                  </div>
                  {isExpanded ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
                </button>

                {isExpanded && (
                  <div className="p-4 space-y-8">
                    {branchStaff.length === 0 ? (
                      <div className="py-6 text-center text-gray-400">{t('이 지점에 등록된 직원이 없습니다.')}</div>
                    ) : (
                      workTypes.map(wt => {
                        const typeStaff = branchStaff.filter(s => s.work_type === wt);
                        if (typeStaff.length === 0) return null;
                        
                        return (
                          <div key={wt} className="space-y-2">
                            <h4 className="font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-2 mb-4">
                              <span className="w-1.5 h-4 bg-indigo-500 rounded-full"></span>
                              {wt} <span className="text-xs text-gray-400 font-normal">({typeStaff.length})</span>
                            </h4>
                            
                            <div className="relative">
                              <div className="flex">
                                <div className="w-48 shrink-0">
                                  <div className="h-8"></div>
                                  {typeStaff.map(staff => {
                                    const record = dateAttendances.find(a => a.uid === staff.uid || a.employee_name === staff.user_name || a.employee_name === staff.name);
                                    const empName = staff.user_name || staff.name || '?';
                                    const avatarInitial = empName.charAt(0);
                                    return (
                                      <div key={staff.uid} className="h-14 flex items-center pr-3">
                                        <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm mr-3 shrink-0 shadow-sm ${record?.check_in ? 'bg-indigo-500 text-white' : 'bg-gray-200 dark:bg-neutral-700 text-gray-500 dark:text-gray-400'}`}>
                                          {avatarInitial}
                                        </div>
                                        <div className="flex flex-col min-w-0">
                                          <span className="font-semibold text-gray-800 dark:text-gray-200 text-sm truncate">{empName}</span>
                                          <span className="text-[11px] text-gray-500 dark:text-gray-400 truncate">{staff.rank}</span>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>

                                <div
                                  className="flex-1 overflow-x-auto select-none cursor-grab active:cursor-grabbing"
                                  onMouseDown={handleTimelineDragStart}
                                  onMouseLeave={handleTimelineDragEnd}
                                  onMouseUp={handleTimelineDragEnd}
                                  onMouseMove={handleTimelineDragMove}
                                  onTouchStart={handleTimelineDragStart}
                                  onTouchEnd={handleTimelineDragEnd}
                                  onTouchCancel={handleTimelineDragEnd}
                                  onTouchMove={handleTimelineDragMove}
                                >
                                  <div className="min-w-[1800px] relative">
                                    <div className="flex relative h-8 border-b border-gray-100 dark:border-neutral-800 mb-0">
                                      {Array.from({ length: (END_HOUR - START_HOUR) * 2 + 1 }).map((_, i) => {
                                        const isHour = i % 2 === 0;
                                        const hour = START_HOUR + Math.floor(i / 2);
                                        if (!isHour && hour === END_HOUR) return null;
                                        
                                        if (isHour) {
                                          const label = hour === 0 ? '0시(자정)' : hour < 12 ? `오전 ${hour}시` : hour === 12 ? '12시(정오)' : `오후 ${hour - 12}시`;
                                          return (
                                            <div key={i} className="absolute text-[11px] font-medium text-gray-500 dark:text-gray-400 whitespace-nowrap" style={{ left: `${(i * 30 / TOTAL_MINUTES) * 100}%`, transform: 'translateX(-50%)', top: '4px' }}>
                                              {label}
                                            </div>
                                          );
                                        } else {
                                          return (
                                            <div key={i} className="absolute text-[10px] text-gray-400/70 dark:text-gray-500/70 whitespace-nowrap" style={{ left: `${(i * 30 / TOTAL_MINUTES) * 100}%`, transform: 'translateX(-50%)', top: '6px' }}>
                                              {t('30분')}</div>
                                          );
                                        }
                                      })}
                                    </div>

                                    <div className="absolute top-8 bottom-0 left-0 right-0 pointer-events-none flex z-0">
                                      {Array.from({ length: (END_HOUR - START_HOUR) * 2 + 1 }).map((_, i) => {
                                        const isHour = i % 2 === 0;
                                        return (
                                          <div 
                                            key={i} 
                                            className={`absolute top-0 bottom-0 border-l ${isHour ? 'border-gray-200 dark:border-neutral-700' : 'border-gray-100 dark:border-neutral-800/40 border-dashed'}`} 
                                            style={{ left: `${(i * 30 / TOTAL_MINUTES) * 100}%` }}
                                          ></div>
                                        );
                                      })}
                                    </div>

                                    <div className="space-y-0 relative z-10 pt-0">
                                      {typeStaff.map(staff => {
                                        const record = dateAttendances.find(a => a.uid === staff.uid || a.employee_name === staff.user_name || a.employee_name === staff.name);
                                        
                                        let workDuration = '';
                                        let startPct = 0;
                                        let endPct = 0;

                                        if (record && record.check_in) {
                                          const isYesterday = attendanceFilterDate && record.date !== attendanceFilterDate;
                                          const [inH, inM] = record.check_in.split(':').map(Number);
                                          
                                          if (isYesterday) {
                                            startPct = 0; // 어제 시작된 근무는 오늘은 자정(0시)부터 그려짐
                                            if (record.check_out) {
                                              endPct = timeToPercent(record.check_out);
                                              const [outH, outM] = record.check_out.split(':').map(Number);
                                              let mins = (outH * 60 + outM) - (inH * 60 + inM);
                                              if (mins < 0) mins += 24 * 60;
                                              workDuration = `(전일) ${Math.floor(mins / 60)}시간 ${mins % 60}분 근무`;
                                            } else {
                                              const now = new Date();
                                              const kst = new Date(now.getTime() + (9 * 60 * 60 * 1000));
                                              if (attendanceFilterDate === kst.toISOString().split('T')[0]) {
                                                const currentH = Number(kst.toISOString().split('T')[1].slice(0, 2));
                                                const currentM = Number(kst.toISOString().split('T')[1].slice(3, 5));
                                                endPct = timeToPercent(`${currentH}:${currentM}`);
                                                let mins = (currentH * 60 + currentM) - (inH * 60 + inM);
                                                if (mins < 0) mins += 24 * 60;
                                                workDuration = `(전일) ${Math.floor(mins / 60)}시간 ${mins % 60}분 근무 (진행중)`;
                                              } else {
                                                endPct = 100;
                                                workDuration = '퇴근 미체크 (전일)';
                                              }
                                            }
                                          } else {
                                            startPct = timeToPercent(record.check_in);
                                            if (record.check_out) {
                                              endPct = timeToPercent(record.check_out);
                                              const [outH, outM] = record.check_out.split(':').map(Number);
                                              let mins = (outH * 60 + outM) - (inH * 60 + inM);
                                              if (mins < 0) { mins += 24 * 60; endPct = 100; } // 다음날로 넘어가면 오늘은 24시까지만 그려짐
                                              workDuration = `${Math.floor(mins / 60)}시간 ${mins % 60}분 근무`;
                                            } else {
                                              const now = new Date();
                                              const kst = new Date(now.getTime() + (9 * 60 * 60 * 1000));
                                              const isToday = attendanceFilterDate === kst.toISOString().split('T')[0];
                                              if (isToday) {
                                                const currentH = Number(kst.toISOString().split('T')[1].slice(0, 2));
                                                const currentM = Number(kst.toISOString().split('T')[1].slice(3, 5));
                                                endPct = timeToPercent(`${currentH}:${currentM}`);
                                                let mins = (currentH * 60 + currentM) - (inH * 60 + inM);
                                                if (mins < 0) { mins += 24 * 60; endPct = 100; }
                                                workDuration = `${Math.floor(mins / 60)}시간 ${mins % 60}분 근무 (진행중)`;
                                              } else {
                                                endPct = 100;
                                                workDuration = '퇴근 미체크';
                                              }
                                            }
                                          }
                                          if (endPct <= startPct) endPct = startPct + 2;
                                        }

                                        return (
                                          <div key={staff.uid} className="h-14 relative flex items-center">
                                            {record?.check_in ? (
                                              <div
                                                className="absolute h-11 rounded-full overflow-hidden flex flex-col justify-center px-4 bg-blue-100 dark:bg-blue-900/40 border border-blue-200 dark:border-blue-800 shadow-sm animate-in fade-in duration-300"
                                                style={{ left: `${startPct}%`, width: `${endPct - startPct}%`, minWidth: '160px' }}
                                              >
                                                <div className="absolute inset-0 opacity-20 pointer-events-none" style={{ backgroundImage: 'repeating-linear-gradient(45deg, transparent, transparent 10px, #2563eb 10px, #2563eb 20px)' }}></div>
                                                <div className="relative z-10 flex flex-col">
                                                  <span className="text-sm font-bold text-blue-900 dark:text-blue-100 truncate">{record.check_in} - {record.check_out || ''}</span>
                                                  <span className="text-[11px] text-blue-700 dark:text-blue-300 truncate font-medium">{workDuration}</span>
                                                </div>
                                              </div>
                                            ) : (
                                              <div className="absolute h-10 flex items-center px-4 rounded-full bg-gray-50 dark:bg-neutral-800/50 border border-gray-100 dark:border-neutral-800" style={{ left: '0%', width: '100px' }}>
                                                <span className="text-xs text-gray-400">{t('미출근')}</span>
                                              </div>
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
