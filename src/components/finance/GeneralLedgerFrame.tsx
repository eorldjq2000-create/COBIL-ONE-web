"use client";
import React, { useState, useEffect, useMemo } from 'react';
import { Lock, Calendar, FileText } from "lucide-react";
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/lib/firebase';
import { collection, getDocs } from 'firebase/firestore';
import { useLanguage } from "@/contexts/LanguageContext";
import { hasPermission } from '@/utils/permissions';

export default function GeneralLedgerFrame() {
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const hasCustomPermission = hasPermission(appUser, 'canViewFinance', appUser?.companyDefaultWriteRank);
  
  const [isLoading, setIsLoading] = useState(true);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [allEntries, setAllEntries] = useState<any[]>([]);
  
  // 상태: 필터
  const today = new Date().toISOString().split('T')[0];
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [isRecentWeek, setIsRecentWeek] = useState(false);
  const [monthInput, setMonthInput] = useState('');
  
  // 상태: 선택된 계정과목
  const [selectedAccountCode, setSelectedAccountCode] = useState<string>('');

  useEffect(() => {
    if (appUser?.company_code) {
      loadInitialData();
    }
  }, [appUser]);

  const loadInitialData = async () => {
    if (!appUser?.company_code) return;
    setIsLoading(true);
    try {
      const cc = appUser.company_code;
      
      // 계정과목 및 전표 조회를 병렬로 수행
      const [accSnap, entSnap] = await Promise.all([
        getDocs(collection(db, 'Companies', cc, 'Accounts')),
        getDocs(collection(db, 'Companies', cc, 'JournalEntries'))
      ]);

      const loadedAccounts = accSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      const uniqueAccounts = Array.from(new Map(loadedAccounts.map((item:any) => [item.code, item])).values());
      
      const DEFAULT_KOREAN_ACCOUNTS = [
        { id: '101', code: '101', name: '현금', category: '자산' },
        { id: '103', code: '103', name: '보통예금', category: '자산' },
        { id: '108', code: '108', name: '외상매출금', category: '자산' },
        { id: '120', code: '120', name: '미수금', category: '자산' },
        { id: '146', code: '146', name: '상품', category: '자산' },
        { id: '251', code: '251', name: '외상매입금', category: '부채' },
        { id: '253', code: '253', name: '미지급금', category: '부채' },
        { id: '254', code: '254', name: '예수금', category: '부채' },
        { id: '331', code: '331', name: '자본금', category: '자본' },
        { id: '401', code: '401', name: '매출', category: '수익' },
        { id: '801', code: '801', name: '급여', category: '비용' },
        { id: '811', code: '811', name: '복리후생비', category: '비용' },
        { id: '812', code: '812', name: '여비교통비', category: '비용' },
        { id: '813', code: '813', name: '접대비', category: '비용' },
        { id: '814', code: '814', name: '통신비', category: '비용' },
        { id: '815', code: '815', name: '수도광열비', category: '비용' },
        { id: '816', code: '816', name: '세금과공과', category: '비용' },
        { id: '819', code: '819', name: '임차료', category: '비용' },
        { id: '820', code: '820', name: '수선비', category: '비용' },
        { id: '822', code: '822', name: '차량유지비', category: '비용' },
        { id: '830', code: '830', name: '소모품비', category: '비용' },
        { id: '831', code: '831', name: '수수료비용', category: '비용' },
        { id: '833', code: '833', name: '광고선전비', category: '비용' }
      ];

      const finalAccounts = uniqueAccounts.length > 0 ? uniqueAccounts : DEFAULT_KOREAN_ACCOUNTS;
      setAccounts((finalAccounts as any[]).sort((a:any, b:any) => a.code.localeCompare(b.code)));
      
      const data = entSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setAllEntries(data);
    } catch (error) {
      console.error(error);
    } finally {
      setIsLoading(false);
    }
  };

  // 필터 핸들러
  const handleMonthChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const monthVal = e.target.value;
    setMonthInput(monthVal);
    setIsRecentWeek(false);
    if (monthVal) {
      const [year, month] = monthVal.split('-');
      const firstDay = new Date(Number(year), Number(month) - 1, 1);
      const lastDay = new Date(Number(year), Number(month), 0);
      const toLocalISOString = (d: Date) => {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
      };
      setStartDate(toLocalISOString(firstDay));
      setEndDate(toLocalISOString(lastDay));
    } else {
      setStartDate(today);
      setEndDate(today);
    }
  };

  const handleRecentWeekToggle = (e: React.ChangeEvent<HTMLInputElement>) => {
    const checked = e.target.checked;
    setIsRecentWeek(checked);
    if (checked) {
      setMonthInput('');
    } else {
      setStartDate(today);
      setEndDate(today);
    }
  };

  const handleSetToday = () => {
    setIsRecentWeek(false);
    setMonthInput('');
    setStartDate(today);
    setEndDate(today);
  };

  // 원장 데이터 계산 로직
  const ledgerData = useMemo(() => {
    if (!selectedAccountCode) return null;
    
    // 선택된 계정 정보 확인
    const accountInfo = accounts.find(a => a.code === selectedAccountCode);
    if (!accountInfo) return null;
    
    const isAssetOrExpense = accountInfo.code.startsWith('1') || accountInfo.code.startsWith('2') || accountInfo.code.startsWith('5') || accountInfo.code.startsWith('8');
    
    // 날짜 계산
    let filterStart = startDate;
    let filterEnd = endDate;
    if (isRecentWeek) {
      const weekAgo = new Date();
      weekAgo.setDate(weekAgo.getDate() - 7);
      filterStart = weekAgo.toISOString().split('T')[0];
      filterEnd = today;
    }

    // 1. 선택된 계정이 포함된 모든 전표 라인 추출 후 시간순 정렬
    const allLines: any[] = [];
    allEntries.forEach(entry => {
      if (!entry.lines) return;
      const targetLines = entry.lines.filter((l:any) => l.account_code === selectedAccountCode);
      targetLines.forEach((tLine:any) => {
        allLines.push({
          date: entry.date,
          created_at: new Date(entry.created_at || 0).getTime() || 0,
          description: entry.description,
          client_name: entry.client_name,
          debit: tLine.debit || 0,
          credit: tLine.credit || 0,
          entryId: entry.id
        });
      });
    });

    // 날짜 오름차순 정렬 (원장은 과거부터 누적되어야 하므로 Ascending)
    allLines.sort((a, b) => {
      const dateA = new Date(a.date).getTime();
      const dateB = new Date(b.date).getTime();
      if (dateA !== dateB) return dateA - dateB;
      return a.created_at - b.created_at;
    });

    // 2. 이월잔액(전기이월) 계산 (filterStart 이전 일자)
    let carriedForwardBalance = 0;
    let carriedForwardDebit = 0;
    let carriedForwardCredit = 0;
    
    const previousLines = filterStart ? allLines.filter(l => l.date < filterStart) : [];
    previousLines.forEach(l => {
      carriedForwardDebit += l.debit;
      carriedForwardCredit += l.credit;
    });
    
    if (isAssetOrExpense) {
      carriedForwardBalance = carriedForwardDebit - carriedForwardCredit;
    } else {
      carriedForwardBalance = carriedForwardCredit - carriedForwardDebit;
    }

    // 3. 필터 기간 내의 거래 추출 및 잔액 누적
    const currentLines = allLines.filter(l => {
      if (filterStart && l.date < filterStart) return false;
      if (filterEnd && l.date > filterEnd) return false;
      return true;
    });

    let runningBalance = carriedForwardBalance;
    const displayLines = currentLines.map(l => {
      if (isAssetOrExpense) {
        runningBalance += (l.debit - l.credit);
      } else {
        runningBalance += (l.credit - l.debit);
      }
      return { ...l, balance: runningBalance };
    });

    // 4. 기간 내 합계 계산
    const periodDebit = currentLines.reduce((sum, l) => sum + l.debit, 0);
    const periodCredit = currentLines.reduce((sum, l) => sum + l.credit, 0);

    return {
      accountInfo,
      carriedForwardBalance,
      displayLines,
      periodDebit,
      periodCredit,
      finalBalance: runningBalance
    };

  }, [selectedAccountCode, allEntries, startDate, endDate, isRecentWeek, accounts]);

  if (appUser && !hasCustomPermission) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] p-8 text-center bg-gray-50 dark:bg-neutral-900 rounded-xl m-4 border border-gray-200 dark:border-neutral-800">
        <Lock className="w-16 h-16 text-neutral-300 dark:text-neutral-700 mb-4" />
        <h2 className="text-xl font-bold text-neutral-800 dark:text-white mb-2">{t('접근 권한이 없습니다')}</h2>
        <p className="text-neutral-500 dark:text-neutral-400">
          {t('이 메뉴를 열람할 권한이 부여되지 않았습니다.')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 상단 검색 및 필터 바 */}
      <div className="bg-white dark:bg-neutral-900 rounded-2xl p-5 border border-gray-200 dark:border-neutral-800 shadow-sm flex flex-col xl:flex-row xl:items-center gap-6 justify-between">
        
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          {/* 계정과목 선택 */}
          <div className="flex items-center gap-2">
            <label className="text-sm font-semibold text-gray-700 dark:text-gray-300 min-w-max">{t('계정과목')}</label>
            <select
              value={selectedAccountCode}
              onChange={(e) => setSelectedAccountCode(e.target.value)}
              className="w-full sm:w-64 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 bg-transparent font-medium text-gray-900 dark:text-white"
            >
              <option value="">{t('-- 계정과목을 선택하세요 --')}</option>
              {accounts.map(acc => (
                <option key={acc.id} value={acc.code}>[{acc.code}] {acc.name}</option>
              ))}
            </select>
          </div>

          {/* 필터 그룹 */}
          <div className="flex flex-wrap items-center gap-3 sm:border-l sm:border-gray-200 dark:sm:border-neutral-700 sm:pl-4">
            <div className="flex items-center gap-2 bg-gray-50 dark:bg-neutral-800 p-1.5 rounded-lg border border-gray-200 dark:border-neutral-700">
              <Calendar className="w-4 h-4 text-gray-500 ml-1" />
              <input 
                type="month"
                value={monthInput}
                onChange={handleMonthChange}
                className="px-2 py-1 text-sm bg-transparent outline-none w-32 text-gray-900 dark:text-white"
              />
            </div>
            
            <div className="flex items-center gap-2">
              <button 
                onClick={handleSetToday}
                className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${(!isRecentWeek && !monthInput && startDate === today && endDate === today) ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-400' : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-neutral-800'}`}
              >
                {t('당일')}
              </button>
              <label className="flex items-center gap-2 text-sm font-medium text-gray-700 dark:text-gray-300 cursor-pointer hover:bg-gray-50 dark:hover:bg-neutral-800 px-2 py-1.5 rounded-md">
                <input 
                  type="checkbox"
                  checked={isRecentWeek}
                  onChange={handleRecentWeekToggle}
                  className="w-4 h-4 text-indigo-600 rounded border-gray-300 focus:ring-indigo-500 cursor-pointer"
                />
                {t('최근 1주일')}
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* 원장 데이터 표시 영역 */}
      {isLoading ? (
        <div className="p-12 text-center text-gray-500">{t('데이터를 불러오는 중입니다...')}</div>
      ) : !selectedAccountCode ? (
        <div className="bg-white dark:bg-neutral-900 rounded-2xl p-12 border border-gray-200 dark:border-neutral-800 flex flex-col items-center justify-center text-center shadow-sm">
          <FileText className="w-12 h-12 text-gray-300 dark:text-neutral-700 mb-4" />
          <h3 className="text-lg font-medium text-gray-900 dark:text-white mb-2">{t('조회할 계정과목을 선택해주세요')}</h3>
          <p className="text-gray-500 dark:text-gray-400">
            {t('상단 드롭다운에서 조회할 계정과목을 선택하면 해당 장부 내역이 나타납니다.')}
          </p>
        </div>
      ) : !ledgerData ? (
          <div className="p-12 text-center text-gray-500">{t('계정과목 정보에 오류가 있습니다.')}</div>
      ) : (
        <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-sm border border-gray-200 dark:border-neutral-800 overflow-hidden">
          
          <div className="bg-gray-50 dark:bg-neutral-800/50 p-4 border-b border-gray-200 dark:border-neutral-800 flex flex-wrap gap-4 justify-between items-center">
            <div>
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                [{ledgerData.accountInfo.code}] {ledgerData.accountInfo.name} {t('원장')}
              </h3>
              <p className="text-sm text-gray-500 mt-1">
                {t('조회 기간:')} {isRecentWeek ? t('최근 1주일') : (startDate === endDate && startDate === today ? t('당일') : `${startDate} ~ ${endDate}`)}
              </p>
            </div>
            <div className="flex gap-4">
              <div className="text-right">
                <div className="text-xs text-gray-500 font-medium">{t('전기(조회시작전) 이월잔액')}</div>
                <div className="font-bold text-gray-700 dark:text-gray-300">{formatCurrency(ledgerData.carriedForwardBalance)}</div>
              </div>
              <div className="text-right border-l border-gray-300 dark:border-neutral-700 pl-4">
                <div className="text-xs text-indigo-600 dark:text-indigo-400 font-medium">{t('조회 종료일 최종잔액')}</div>
                <div className="font-bold text-lg text-indigo-700 dark:text-indigo-300">{formatCurrency(ledgerData.finalBalance)}</div>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-gray-700 uppercase bg-gray-100 dark:bg-neutral-800 dark:text-gray-300 border-b border-gray-200 dark:border-neutral-700">
                <tr>
                  <th className="px-5 py-3 font-semibold">{t('일자')}</th>
                  <th className="px-5 py-3 font-semibold">{t('적요 / 거래처')}</th>
                  <th className="px-5 py-3 font-semibold text-right">{t('차변(증가)')}</th>
                  <th className="px-5 py-3 font-semibold text-right">{t('대변(감소)')}</th>
                  <th className="px-5 py-3 font-semibold text-right text-indigo-700 dark:text-indigo-400">{t('잔액')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-neutral-800">
                {/* 전기이월 행 */}
                {startDate && (
                  <tr className="bg-orange-50/50 dark:bg-orange-900/10">
                    <td className="px-5 py-3 text-gray-500">{t('이전')}</td>
                    <td className="px-5 py-3 font-medium text-gray-700 dark:text-gray-300">{t('전기(조회일 이전) 이월잔액')}</td>
                    <td className="px-5 py-3 text-right text-gray-400">-</td>
                    <td className="px-5 py-3 text-right text-gray-400">-</td>
                    <td className="px-5 py-3 text-right font-bold text-gray-900 dark:text-white">
                      {ledgerData.carriedForwardBalance.toLocaleString()}
                    </td>
                  </tr>
                )}
                
                {ledgerData.displayLines.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-12 text-center text-gray-500">
                      {t('조회 기간 내에 발생한 거래 내역이 없습니다.')}
                    </td>
                  </tr>
                ) : ledgerData.displayLines.map((line, idx) => (
                  <tr key={`${line.entryId}-${idx}`} className="hover:bg-gray-50 dark:hover:bg-neutral-800/50 transition-colors">
                    <td className="px-5 py-3 whitespace-nowrap text-gray-600 dark:text-gray-400">{line.date}</td>
                    <td className="px-5 py-3">
                      <div className="font-medium text-gray-900 dark:text-white">{line.description}</div>
                      {line.client_name && <div className="text-xs text-gray-500 mt-0.5">{line.client_name}</div>}
                    </td>
                    <td className="px-5 py-3 text-right font-medium text-blue-600 dark:text-blue-400">
                      {line.debit > 0 ? line.debit.toLocaleString() : '-'}
                    </td>
                    <td className="px-5 py-3 text-right font-medium text-red-600 dark:text-red-400">
                      {line.credit > 0 ? line.credit.toLocaleString() : '-'}
                    </td>
                    <td className="px-5 py-3 text-right font-bold text-gray-900 dark:text-white bg-indigo-50/30 dark:bg-indigo-900/10">
                      {line.balance.toLocaleString()}
                    </td>
                  </tr>
                ))}
                
                {/* 월계/누계 영역 */}
                <tr className="bg-gray-100 dark:bg-neutral-800 font-bold border-t-2 border-gray-300 dark:border-neutral-700">
                  <td colSpan={2} className="px-5 py-3 text-center">{t('조회 기간 합계 (누계)')}</td>
                  <td className="px-5 py-3 text-right text-blue-700 dark:text-blue-400">{ledgerData.periodDebit.toLocaleString()}</td>
                  <td className="px-5 py-3 text-right text-red-700 dark:text-red-400">{ledgerData.periodCredit.toLocaleString()}</td>
                  <td className="px-5 py-3 text-right text-indigo-700 dark:text-indigo-400">{ledgerData.finalBalance.toLocaleString()}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
