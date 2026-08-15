"use client";

import React from 'react';
import { useLanguage } from "@/contexts/LanguageContext";

interface AttendanceTimelineRowProps {
  staff: any;
  record: any;
  attendanceFilterDate: string;
  timeToPercent: (timeStr: string) => number;
}

export function AttendanceTimelineRow({
  staff,
  record,
  attendanceFilterDate,
  timeToPercent,
}: AttendanceTimelineRowProps) {
  const { t } = useLanguage();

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
        if (mins < 0) {
          mins += 24 * 60;
          endPct = 100;
        } // 다음날로 넘어가면 오늘은 24시까지만 그려짐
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
          if (mins < 0) {
            mins += 24 * 60;
            endPct = 100;
          }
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
          <div
            className="absolute inset-0 opacity-20 pointer-events-none"
            style={{
              backgroundImage:
                'repeating-linear-gradient(45deg, transparent, transparent 10px, #2563eb 10px, #2563eb 20px)',
            }}
          ></div>
          <div className="relative z-10 flex flex-col">
            <span className="text-sm font-bold text-blue-900 dark:text-blue-100 truncate">
              {record.check_in} - {record.check_out || ''}
            </span>
            <span className="text-[11px] text-blue-700 dark:text-blue-300 truncate font-medium">{workDuration}</span>
          </div>
        </div>
      ) : (
        <div
          className="absolute h-10 flex items-center px-4 rounded-full bg-gray-50 dark:bg-neutral-800/50 border border-gray-100 dark:border-neutral-800"
          style={{ left: '0%', width: '100px' }}
        >
          <span className="text-xs text-gray-400">{t('미출근')}</span>
        </div>
      )}
    </div>
  );
}
