"use client";

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useLaborCalculators } from '@/hooks/hr/useLaborCalculators';
import { Clock, Calculator, Calendar, AlertCircle, CheckCircle, ShieldAlert } from 'lucide-react';

function NumField({ label, val, setVal }: { label: string; val: number; setVal: (n: number) => void }) {
  return (
    <div>
      <label className="text-neutral-500">{label}</label>
      <input type="number" value={val} onChange={(e) => setVal(Number(e.target.value))}
        className="w-full mt-1 p-2 border rounded-lg dark:bg-neutral-800 dark:border-neutral-700 font-medium" />
    </div>
  );
}

const fmt = (n: number) => new Intl.NumberFormat('ko-KR').format(n);

export default function LaborCalculators() {
  const { t } = useLanguage();
  const {
    weeklyResult, weeklyLoading, weeklyError, calculateWeekly52,
    severanceResult, severanceLoading, severanceError, calculateSeverance,
    annualResult, annualLoading, annualError, calculateAnnualLeave,
  } = useLaborCalculators();

  const [activeTab, setActiveTab] = useState<'weekly' | 'severance' | 'annual'>('weekly');
  const [wRegular, setWRegular] = useState(40); const [wOvertime, setWOvertime] = useState(8);
  const [wNight, setWNight] = useState(0); const [wHoliday, setWHoliday] = useState(0);
  const [sJoinDate, setSJoinDate] = useState('2023-01-01'); const [sRetireDate, setSRetireDate] = useState('2026-01-01');
  const [sWages, setSWages] = useState(9000000); const [aDays, setADays] = useState(5); const [aSalary, setASalary] = useState(3000000);

  const tabClass = (key: 'weekly' | 'severance' | 'annual') =>
    `px-3 py-1.5 rounded-lg transition ${
      activeTab === key ? 'bg-white dark:bg-neutral-700 text-neutral-900 dark:text-white shadow-xs' : 'text-neutral-500 hover:text-neutral-900'
    }`;

  return (
    <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 p-6 space-y-6 shadow-xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-neutral-100 dark:border-neutral-800">
        <div>
          <h2 className="text-lg font-bold text-neutral-900 dark:text-white flex items-center gap-2">
            <Calculator className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            {t('근로기준법 준수 계산기 3종')}
          </h2>
          <p className="text-xs text-neutral-500 mt-1">{t('주 52시간제, 법정 퇴직금, 미사용 연차수당 규정 준수 여부를 모의 산정합니다.')}</p>
        </div>
        <div className="flex items-center gap-1 bg-neutral-100 dark:bg-neutral-800 p-1 rounded-xl text-xs font-semibold">
          <button type="button" onClick={() => setActiveTab('weekly')} className={tabClass('weekly')}>{t('주 52시간')}</button>
          <button type="button" onClick={() => setActiveTab('severance')} className={tabClass('severance')}>{t('퇴직금')}</button>
          <button type="button" onClick={() => setActiveTab('annual')} className={tabClass('annual')}>{t('연차수당')}</button>
        </div>
      </div>

      {activeTab === 'weekly' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-3 bg-neutral-50 dark:bg-neutral-800/40 p-4 rounded-xl border border-neutral-100 dark:border-neutral-800">
            <h3 className="text-xs font-bold text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-neutral-500" />
              {t('주간 근무시간 입력')}
            </h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <NumField label={t('기본 근로 (최대 40시간)')} val={wRegular} setVal={setWRegular} />
              <NumField label={t('연장 근로')} val={wOvertime} setVal={setWOvertime} />
              <NumField label={t('야간 근로 (22~06시)')} val={wNight} setVal={setWNight} />
              <NumField label={t('휴일 근로')} val={wHoliday} setVal={setWHoliday} />
            </div>
            <button type="button" disabled={weeklyLoading}
              className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition"
              onClick={() => calculateWeekly52({ regularHours: wRegular, overtimeHours: wOvertime, nightHours: wNight, holidayHours: wHoliday })}>
              {weeklyLoading ? t('점검 중...') : t('주 52시간 적합성 점검')}
            </button>
            {weeklyError && <p className="text-xs text-red-600">{weeklyError}</p>}
          </div>

          <div className="p-4 bg-neutral-50 dark:bg-neutral-800/40 rounded-xl border border-neutral-100 dark:border-neutral-800 flex flex-col justify-center">
            {weeklyResult ? (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  {weeklyResult.status === 'NORMAL' && <CheckCircle className="w-5 h-5 text-emerald-600" />}
                  {weeklyResult.status === 'WARNING' && <AlertCircle className="w-5 h-5 text-amber-600" />}
                  {weeklyResult.status === 'VIOLATION' && <ShieldAlert className="w-5 h-5 text-rose-600" />}
                  <span className="font-bold text-sm text-neutral-900 dark:text-white">
                    {weeklyResult.status === 'NORMAL' ? t('정상 준수') : weeklyResult.status === 'WARNING' ? t('한도 임박 경고') : t('법정 한도 초과 위반')}
                  </span>
                </div>
                <p className="text-xs text-neutral-600 dark:text-neutral-300">{weeklyResult.message}</p>
                <div className="text-xs text-neutral-500 space-y-1 pt-2 border-t border-neutral-200 dark:border-neutral-700">
                  <p>{t('총 근로시간')}: <span className="font-bold text-neutral-800 dark:text-neutral-200">{weeklyResult.totalHours} {t('시간')}</span></p>
                  {weeklyResult.overtimeExceededHours > 0 && (
                    <p className="text-rose-600 font-bold">{t('초과 시간')}: {weeklyResult.overtimeExceededHours} {t('시간')}</p>
                  )}
                </div>
              </div>
            ) : (
              <div className="text-center text-xs text-neutral-400 py-6">{t('좌측 근무시간을 입력 후 점검을 실행하세요.')}</div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'severance' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-3 bg-neutral-50 dark:bg-neutral-800/40 p-4 rounded-xl border border-neutral-100 dark:border-neutral-800">
            <h3 className="text-xs font-bold text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-neutral-500" />
              {t('퇴직금 산정 정보')}
            </h3>
            <div className="space-y-2 text-xs">
              <div>
                <label className="text-neutral-500">{t('입사일')}</label>
                <input type="date" value={sJoinDate} onChange={(e) => setSJoinDate(e.target.value)}
                  className="w-full mt-1 p-2 border rounded-lg dark:bg-neutral-800 dark:border-neutral-700" />
              </div>
              <div>
                <label className="text-neutral-500">{t('퇴사일(기준일)')}</label>
                <input type="date" value={sRetireDate} onChange={(e) => setSRetireDate(e.target.value)}
                  className="w-full mt-1 p-2 border rounded-lg dark:bg-neutral-800 dark:border-neutral-700" />
              </div>
              <NumField label={t('직전 3개월 임금 총액 (원)')} val={sWages} setVal={setSWages} />
            </div>
            <button type="button" disabled={severanceLoading}
              className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition"
              onClick={() => calculateSeverance({ joinDate: sJoinDate, retireDate: sRetireDate, recent3MonthsTotalWages: sWages })}>
              {severanceLoading ? t('계산 중...') : t('법정 퇴직금 계산')}
            </button>
            {severanceError && <p className="text-xs text-red-600">{severanceError}</p>}
          </div>

          <div className="p-4 bg-neutral-50 dark:bg-neutral-800/40 rounded-xl border border-neutral-100 dark:border-neutral-800 flex flex-col justify-center">
            {severanceResult ? (
              <div className="space-y-3">
                <span className="text-xs text-neutral-500">{t('법정 퇴직금 계산 결과')}</span>
                <p className="text-2xl font-black text-indigo-600 dark:text-indigo-400">{fmt(severanceResult.severancePay)} {t('원')}</p>
                <div className="text-xs text-neutral-500 space-y-1 pt-2 border-t border-neutral-200 dark:border-neutral-700">
                  <p>
                    {t('근속일수')}: <span className="font-semibold text-neutral-800">
                      {severanceResult.serviceDays} {t('일')} ({severanceResult.serviceYears} {t('년')})
                    </span>
                  </p>
                  <p>{t('1일 평균임금')}: <span className="font-semibold text-neutral-800">{fmt(severanceResult.averageDailyWage)} {t('원')}</span></p>
                </div>
              </div>
            ) : (
              <div className="text-center text-xs text-neutral-400 py-6">{t('입사일과 임금을 입력 후 계산을 실행하세요.')}</div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'annual' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-3 bg-neutral-50 dark:bg-neutral-800/40 p-4 rounded-xl border border-neutral-100 dark:border-neutral-800">
            <h3 className="text-xs font-bold text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-neutral-500" />
              {t('연차수당 산정 정보')}
            </h3>
            <div className="space-y-2 text-xs">
              <NumField label={t('미사용 연차일수 (일)')} val={aDays} setVal={setADays} />
              <NumField label={t('월 통상임금 (원)')} val={aSalary} setVal={setASalary} />
            </div>
            <button type="button" disabled={annualLoading}
              className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition"
              onClick={() => calculateAnnualLeave({ unusedDays: aDays, monthlyOrdinarySalary: aSalary })}>
              {annualLoading ? t('계산 중...') : t('미사용 연차수당 계산')}
            </button>
            {annualError && <p className="text-xs text-red-600">{annualError}</p>}
          </div>

          <div className="p-4 bg-neutral-50 dark:bg-neutral-800/40 rounded-xl border border-neutral-100 dark:border-neutral-800 flex flex-col justify-center">
            {annualResult ? (
              <div className="space-y-3">
                <span className="text-xs text-neutral-500">{t('미사용 연차유급휴가 수당')}</span>
                <p className="text-2xl font-black text-indigo-600 dark:text-indigo-400">{fmt(annualResult.allowanceAmount)} {t('원')}</p>
                <div className="text-xs text-neutral-500 space-y-1 pt-2 border-t border-neutral-200 dark:border-neutral-700">
                  <p>{t('미사용 일수')}: <span className="font-semibold text-neutral-800">{annualResult.unusedDays} {t('일')}</span></p>
                  <p>{t('1일 통상임금(8시간)')}: <span className="font-semibold text-neutral-800">{fmt(annualResult.dailyOrdinaryWage)} {t('원')}</span></p>
                </div>
              </div>
            ) : (
              <div className="text-center text-xs text-neutral-400 py-6">{t('미사용 일수와 월 통상임금을 입력 후 계산하세요.')}</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
