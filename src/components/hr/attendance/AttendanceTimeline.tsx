"use client";

import React from 'react';
import { useLanguage } from "@/contexts/LanguageContext";
import { AttendanceTimelineRow } from './AttendanceTimelineRow';

interface AttendanceTimelineProps {
  typeStaff: any[];
  dateAttendances: any[];
  attendanceFilterDate: string;
}

const START_HOUR = 0;
const END_HOUR = 24;
const TOTAL_MINUTES = (END_HOUR - START_HOUR) * 60;

function timeToPercent(timeStr: string) {
  if (!timeStr) return 0;
  const [h, m] = timeStr.split(':').map(Number);
  const mins = (h * 60 + m) - (START_HOUR * 60);
  const clamped = Math.max(0, Math.min(mins, TOTAL_MINUTES));
  return (clamped / TOTAL_MINUTES) * 100;
}

export function AttendanceTimeline({
  typeStaff,
  dateAttendances,
  attendanceFilterDate,
}: AttendanceTimelineProps) {
  const { t } = useLanguage();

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
    <div className="relative">
      <div className="flex">
        {/* Left column: Staff Info */}
        <div className="w-48 shrink-0">
          <div className="h-8"></div>
          {typeStaff.map((staff) => {
            const record = dateAttendances.find(
              (a) => a.uid === staff.uid || a.employee_name === staff.user_name || a.employee_name === staff.name
            );
            const empName = staff.user_name || staff.name || '?';
            const avatarInitial = empName.charAt(0);
            return (
              <div key={staff.uid} className="h-14 flex items-center pr-3">
                <div
                  className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm mr-3 shrink-0 shadow-sm ${
                    record?.check_in ? 'bg-indigo-500 text-white' : 'bg-gray-200 dark:bg-neutral-700 text-gray-500 dark:text-gray-400'
                  }`}
                >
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

        {/* Right column: Drag-scrollable Timeline */}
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
            {/* Hour Markers */}
            <div className="flex relative h-8 border-b border-gray-100 dark:border-neutral-800 mb-0">
              {Array.from({ length: (END_HOUR - START_HOUR) * 2 + 1 }).map((_, i) => {
                const isHour = i % 2 === 0;
                const hour = START_HOUR + Math.floor(i / 2);
                if (!isHour && hour === END_HOUR) return null;

                if (isHour) {
                  const label = hour === 0 ? '0시(자정)' : hour < 12 ? `오전 ${hour}시` : hour === 12 ? '12시(정오)' : `오후 ${hour - 12}시`;
                  return (
                    <div
                      key={i}
                      className="absolute text-[11px] font-medium text-gray-500 dark:text-gray-400 whitespace-nowrap"
                      style={{ left: `${(i * 30 / TOTAL_MINUTES) * 100}%`, transform: 'translateX(-50%)', top: '4px' }}
                    >
                      {label}
                    </div>
                  );
                } else {
                  return (
                    <div
                      key={i}
                      className="absolute text-[10px] text-gray-400/70 dark:text-gray-500/70 whitespace-nowrap"
                      style={{ left: `${(i * 30 / TOTAL_MINUTES) * 100}%`, transform: 'translateX(-50%)', top: '6px' }}
                    >
                      {t('30분')}
                    </div>
                  );
                }
              })}
            </div>

            {/* Vertical grid lines */}
            <div className="absolute top-8 bottom-0 left-0 right-0 pointer-events-none flex z-0">
              {Array.from({ length: (END_HOUR - START_HOUR) * 2 + 1 }).map((_, i) => {
                const isHour = i % 2 === 0;
                return (
                  <div
                    key={i}
                    className={`absolute top-0 bottom-0 border-l ${
                      isHour ? 'border-gray-200 dark:border-neutral-700' : 'border-gray-100 dark:border-neutral-800/40 border-dashed'
                    }`}
                    style={{ left: `${(i * 30 / TOTAL_MINUTES) * 100}%` }}
                  ></div>
                );
              })}
            </div>

            {/* Attendance bars */}
            <div className="space-y-0 relative z-10 pt-0">
              {typeStaff.map((staff) => {
                const record = dateAttendances.find(
                  (a) => a.uid === staff.uid || a.employee_name === staff.user_name || a.employee_name === staff.name
                );
                return (
                  <AttendanceTimelineRow
                    key={staff.uid}
                    staff={staff}
                    record={record}
                    attendanceFilterDate={attendanceFilterDate}
                    timeToPercent={timeToPercent}
                  />
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
