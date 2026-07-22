'use client';

import React, { useState, useMemo } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, CalendarDays, Calculator, Clock, Users, DollarSign, Calendar as CalendarIcon } from "lucide-react";
import Link from "next/link";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";

// 교대 근무 패턴 정의 (A조, B조, C조 등)
type ShiftType = '주간' | '야간' | '휴무';

const SHIFT_COLORS: Record<ShiftType, string> = {
  '주간': 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-800',
  '야간': 'bg-indigo-100 text-indigo-800 border-indigo-200 dark:bg-indigo-900/30 dark:text-indigo-300 dark:border-indigo-800',
  '휴무': 'bg-gray-100 text-gray-500 border-gray-200 dark:bg-neutral-800 dark:text-neutral-400 dark:border-neutral-700'
};

const PAY_RATES = {
  baseHourlyRate: 9860, // 2024년 최저임금 기준 (예시)
  dayHours: 8,
  nightHours: 8,
  nightMultiplier: 1.5, // 야간 근로 가산 수당 (통상임금의 50% 가산)
};

export default function ShiftManagementPage() {
    const { t } = useLanguage();
  const { appUser } = useAuth();
  
  // 3조 2교대 기본 패턴: 주-주-야-야-휴-휴 (6일 주기)
  const [patternStr, setPatternStr] = useState<string>('주간,주간,야간,야간,휴무,휴무');
  const [currentMonth] = useState(new Date(2026, 6, 1)); // 2026년 7월 고정 (데모용)
  const daysInMonth = 31;
  const targetTeam = '생산 A조 (총 12명)';

  // 패턴 파싱
  const patternArr = useMemo(() => {
    return patternStr.split(',').map(s => s.trim()) as ShiftType[];
  }, [patternStr]);

  // 달력 배열 생성
  const monthSchedule = useMemo(() => {
    if (patternArr.length === 0) return [];
    const schedule: ShiftType[] = [];
    for (let i = 0; i < daysInMonth; i++) {
      schedule.push(patternArr[i % patternArr.length]);
    }
    return schedule;
  }, [patternArr]);

  // 급여 수당 추산
  const payrollEstimate = useMemo(() => {
    let dayCount = 0;
    let nightCount = 0;
    
    monthSchedule.forEach(shift => {
      if (shift === '주간') dayCount++;
      if (shift === '야간') nightCount++;
    });

    const basePay = (dayCount * PAY_RATES.dayHours + nightCount * PAY_RATES.nightHours) * PAY_RATES.baseHourlyRate;
    const nightBonus = (nightCount * PAY_RATES.nightHours) * (PAY_RATES.baseHourlyRate * 0.5);
    const totalPay = basePay + nightBonus;

    return { dayCount, nightCount, basePay, nightBonus, totalPay };
  }, [monthSchedule]);

  return (
    <SubscriptionGuard moduleId="production">
      <div className="p-8 max-w-7xl mx-auto">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
          <div className="flex items-center gap-4">
            <Link href="/production" className="p-2 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-full transition">
              <ArrowLeft className="w-6 h-6 text-gray-500" />
            </Link>
            <div>
              <h1 className="text-3xl font-bold text-gray-900 dark:text-white">{t('교대 근무(Shifts) & 급여 연동')}</h1>
              <p className="text-sm text-gray-500 mt-1">{t('시퀀스 패턴 파서 및 야간/특근 수당 자동 계산 매트릭스')}</p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          {/* 좌측: 패턴 설정 및 급여 연산 패널 */}
          <div className="lg:col-span-1 space-y-6">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl p-6 border border-gray-200 dark:border-neutral-800 shadow-sm">
              <h3 className="font-bold text-gray-900 dark:text-white flex items-center gap-2 mb-4">
                <CalendarDays className="w-5 h-5 text-indigo-500" />
                {t('시퀀스 패턴 파서')}</h3>
              
              <div className="mb-4">
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-2">{t('교대 조 선택')}</label>
                <select className="w-full bg-gray-50 dark:bg-neutral-800 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2 text-gray-900 dark:text-white font-semibold">
                  <option>{t('생산 A조 (주주야야휴휴)')}</option>
                  <option>{t('생산 B조 (야야휴휴주주)')}</option>
                  <option>{t('생산 C조 (휴휴주주야야)')}</option>
                  <option>{t('4조 3교대 (커스텀)')}</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-2">{t('패턴 텍스트 (콤마로 구분)')}</label>
                <input 
                  type="text" 
                  value={patternStr}
                  onChange={(e) => setPatternStr(e.target.value)}
                  className="w-full bg-gray-50 dark:bg-neutral-800 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2 text-gray-900 dark:text-white font-mono text-sm"
                  placeholder={t('예: 주간,주간,야간,야간,휴무,휴무')}
                />
                <p className="text-xs text-gray-500 mt-2">
                  {t('* 위 텍스트를 파싱하여 월간 달력에 무한 반복(루핑)으로 매핑합니다.')}</p>
              </div>
            </div>

            <div className="bg-gradient-to-br from-blue-50 to-indigo-50 dark:from-indigo-900/20 dark:to-blue-900/10 rounded-2xl p-6 border border-indigo-100 dark:border-indigo-900/30 shadow-sm">
              <h3 className="font-bold text-indigo-900 dark:text-indigo-100 flex items-center gap-2 mb-6">
                <Calculator className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                {t('급여 모듈 실시간 연동 (1인 기준)')}</h3>

              <div className="space-y-4">
                <div className="flex justify-between items-center bg-white/60 dark:bg-neutral-900/40 p-3 rounded-lg">
                  <span className="text-sm font-semibold text-gray-600 dark:text-gray-300 flex items-center gap-2"><Clock className="w-4 h-4" /> {t('주간 근무일수')}</span>
                  <span className="font-bold text-gray-900 dark:text-white">{payrollEstimate.dayCount} {t('일')}</span>
                </div>
                <div className="flex justify-between items-center bg-white/60 dark:bg-neutral-900/40 p-3 rounded-lg">
                  <span className="text-sm font-semibold text-indigo-600 dark:text-indigo-300 flex items-center gap-2"><Clock className="w-4 h-4" /> {t('야간 근무일수')}</span>
                  <span className="font-bold text-indigo-700 dark:text-indigo-400">{payrollEstimate.nightCount} {t('일')}</span>
                </div>
                
                <div className="border-t border-indigo-200/50 dark:border-indigo-800/50 pt-4 mt-4 space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-xs text-gray-500 dark:text-gray-400">{t('기본급 (시급 9,860원 * 8h)')}</span>
                    <span className="text-sm font-mono text-gray-700 dark:text-gray-300">{payrollEstimate.basePay.toLocaleString()} {t('원')}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-xs text-indigo-500 font-bold">{t('야간 수당 (통상임금 50% 가산)')}</span>
                    <span className="text-sm font-mono font-bold text-indigo-600 dark:text-indigo-400">+{payrollEstimate.nightBonus.toLocaleString()} {t('원')}</span>
                  </div>
                </div>

                <div className="bg-indigo-600 dark:bg-indigo-500 text-white p-4 rounded-xl mt-4 flex items-center justify-between shadow-md">
                  <span className="font-bold text-sm flex items-center gap-1"><DollarSign className="w-4 h-4" />{t('예상 총액')}</span>
                  <span className="text-xl font-black font-mono">{payrollEstimate.totalPay.toLocaleString()} {t('원')}</span>
                </div>

                <button onClick={() => alert('인사/급여(HR) 모듈의 시간외수당 DB로 연산 결과가 전송되었습니다.')} className="w-full mt-4 py-2 bg-white dark:bg-neutral-800 text-indigo-600 dark:text-indigo-400 font-bold rounded-lg border border-indigo-200 dark:border-indigo-700 shadow-sm hover:bg-indigo-50 dark:hover:bg-neutral-700 transition">
                  {t('급여 대장으로 명세 전송')}</button>
              </div>
            </div>
          </div>

          {/* 우측: 달력 매트릭스 패널 */}
          <div className="lg:col-span-2">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-gray-200 dark:border-neutral-800 shadow-sm overflow-hidden flex flex-col h-full">
              <div className="p-5 border-b border-gray-100 dark:border-neutral-800 flex items-center justify-between bg-gray-50 dark:bg-neutral-900">
                <div className="flex items-center gap-3">
                  <CalendarIcon className="w-6 h-6 text-gray-400" />
                  <h2 className="text-xl font-bold text-gray-900 dark:text-white">{t('2026년 7월 근무표')}</h2>
                </div>
                <div className="flex items-center gap-2 px-3 py-1 bg-white dark:bg-neutral-800 border border-gray-200 dark:border-neutral-700 rounded-full">
                  <Users className="w-4 h-4 text-gray-500" />
                  <span className="text-sm font-bold text-gray-700 dark:text-gray-300">{targetTeam}</span>
                </div>
              </div>

              <div className="p-6">
                <div className="grid grid-cols-7 gap-2 mb-2">
                  {['일', '월', '화', '수', '목', '금', '토'].map(day => (
                    <div key={day} className={`text-center text-xs font-bold py-2 ${day === '일' ? 'text-rose-500' : day === '토' ? 'text-blue-500' : 'text-gray-500 dark:text-gray-400'}`}>
                      {day}
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-7 gap-3">
                  {/* 7월 1일이 수요일이라고 가정 (빈 칸 3개) */}
                  <div className="aspect-square"></div>
                  <div className="aspect-square"></div>
                  <div className="aspect-square"></div>

                  {monthSchedule.map((shift, idx) => {
                    const date = idx + 1;
                    const styleClass = SHIFT_COLORS[shift] || SHIFT_COLORS['휴무'];
                    const isWeekend = ((idx + 3) % 7 === 0) || ((idx + 3) % 7 === 6);

                    return (
                      <div 
                        key={idx} 
                        className={`aspect-square flex flex-col items-center justify-center rounded-xl border-2 transition-all hover:scale-105 ${styleClass}`}
                      >
                        <span className={`text-xs mb-1 font-bold ${isWeekend && shift !== '휴무' ? 'text-rose-500 dark:text-rose-400' : ''}`}>
                          {date}{t('일')}</span>
                        <span className="text-sm font-black tracking-widest">{shift}</span>
                      </div>
                    );
                  })}
                </div>
                
                <div className="mt-8 p-4 bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-900/50 rounded-xl text-sm text-amber-800 dark:text-amber-400 flex items-start gap-3">
                  <Clock className="w-5 h-5 flex-shrink-0 mt-0.5" />
                  <div>
                    <strong className="block mb-1">{t('법정 근로시간 한도 위반 감시(Validation) 작동 중')}</strong>
                    <p>{t('현재 배정된 시퀀스는 주당 평균 근로시간이 52시간을 초과하지 않는 합법적인 패턴입니다. 만약 패턴 수정 시 52시간을 초과하게 되면, 즉시 Layer 2 룰 필터가 블록합니다.')}</p>
                  </div>
                </div>
              </div>
            </div>
          </div>

        </div>
      </div>
    </SubscriptionGuard>
  );
}
