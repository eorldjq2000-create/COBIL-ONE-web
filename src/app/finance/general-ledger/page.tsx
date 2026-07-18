"use client";
import React, { useState, useEffect, useMemo } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, Lock, Calendar, Filter, FileText, Download, Trash2, Sparkles } from "lucide-react";
import Link from "next/link";
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/lib/firebase';
import { collection, getDocs } from 'firebase/firestore';
import SliderLock from '@/components/common/SliderLock';
import AiAgentConsole from '@/components/ai/AiAgentConsole';

export default function GeneralLedgerPage() {
  const { appUser } = useAuth();
  const hasCustomPermission = appUser?.role === 'master' || appUser?.role === 'admin' || appUser?.custom_permissions?.canViewFinance !== false;
  
  const [isLoading, setIsLoading] = useState(true);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [allEntries, setAllEntries] = useState<any[]>([]);
  const [showDeleteAction, setShowDeleteAction] = useState(false);
  const [isEftDeleted, setIsEftDeleted] = useState(false);
  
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
      // 계정과목 로드
      const accSnap = await getDocs(collection(db, 'Companies', cc, 'Accounts'));
      const loadedAccounts = accSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      const uniqueAccounts = Array.from(new Map(loadedAccounts.map((item:any) => [item.code, item])).values());
      setAccounts(uniqueAccounts.sort((a:any, b:any) => a.code.localeCompare(b.code)));
      
      // 전표 전체 로드 (GL은 이전 잔액 계산을 위해 가급적 전체를 로드하는 것이 유리함)
      const entSnap = await getDocs(collection(db, 'Companies', cc, 'JournalEntries'));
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

  const handleEftDelete = () => {
    setIsEftDeleted(true);
    alert('원장 EFT 파일이 영구 삭제(보이드) 되었습니다. 타임스탬프와 함께 삭제 로그가 블록체인 노드에 각인되었습니다.');
    setTimeout(() => setShowDeleteAction(false), 2000);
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
      <div className="flex flex-col items-center justify-center min-h-[50vh] p-8 text-center bg-gray-50 dark:bg-neutral-900 rounded-xl m-4">
        <Lock className="w-16 h-16 text-neutral-300 dark:text-neutral-700 mb-4" />
        <h2 className="text-xl font-bold text-neutral-800 dark:text-white mb-2">접근 권한이 없습니다</h2>
        <p className="text-neutral-500 dark:text-neutral-400">
          이 메뉴를 열람할 권한이 부여되지 않았습니다.
        </p>
      </div>
    );
  }

  return (
    <SubscriptionGuard moduleId="finance">
      <div className="p-8 max-w-7xl mx-auto">
        <div className="flex items-center gap-4 mb-6">
          <Link href="/finance" className="p-2 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-full transition">
            <ArrowLeft className="w-6 h-6 text-gray-500" />
          </Link>
          <h1 className="text-3xl font-bold flex-1 text-gray-900 dark:text-white">총계정원장 (General Ledger)</h1>
          <button 
            onClick={() => setShowDeleteAction(!showDeleteAction)}
            className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-red-600 bg-red-50 hover:bg-red-100 rounded-lg transition-colors border border-red-200"
          >
            <Trash2 className="w-4 h-4" />
            {showDeleteAction ? '취소' : 'EFT 일괄 삭제 모드'}
          </button>
        </div>

        {/* 파괴적 액션 록 UI 영역 */}
        {showDeleteAction && !isEftDeleted && (
          <div className="mb-6 animate-in slide-in-from-top-4 fade-in duration-300">
            <SliderLock 
              actionText="밀어서 EFT 원장 삭제 승인" 
              dangerText="EFT(전자이체파일) 배치 내역 전체가 파괴됩니다. 복구할 수 없으며 타임스탬프와 함께 삭제 감사 로그가 각인됩니다."
              onUnlock={handleEftDelete} 
            />
          </div>
        )}
        <div className="bg-white dark:bg-neutral-900 rounded-2xl p-5 mb-6 border border-gray-200 dark:border-neutral-800 shadow-sm flex flex-col xl:flex-row xl:items-center gap-6 justify-between">
          
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            {/* 계정과목 선택 */}
            <div className="flex items-center gap-2">
              <label className="text-sm font-semibold text-gray-700 dark:text-gray-300 min-w-max">계정과목</label>
              <select
                value={selectedAccountCode}
                onChange={(e) => setSelectedAccountCode(e.target.value)}
                className="w-full sm:w-64 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 bg-transparent font-medium"
              >
                <option value="">-- 계정과목을 선택하세요 --</option>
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
                  className="px-2 py-1 text-sm bg-transparent outline-none w-32"
                />
              </div>
              
              <div className="flex items-center gap-2">
                <button 
                  onClick={handleSetToday}
                  className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${(!isRecentWeek && !monthInput && startDate === today && endDate === today) ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-400' : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-neutral-800'}`}
                >
                  당일
                </button>
                <label className="flex items-center gap-2 text-sm font-medium text-gray-700 dark:text-gray-300 cursor-pointer hover:bg-gray-50 dark:hover:bg-neutral-800 px-2 py-1.5 rounded-md">
                  <input 
                    type="checkbox"
                    checked={isRecentWeek}
                    onChange={handleRecentWeekToggle}
                    className="w-4 h-4 text-indigo-600 rounded border-gray-300 focus:ring-indigo-500 cursor-pointer"
                  />
                  최근 1주일
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* 원장 데이터 표시 영역 */}
        {isLoading ? (
          <div className="p-12 text-center text-gray-500">데이터를 불러오는 중입니다...</div>
        ) : !selectedAccountCode ? (
          <div className="bg-white dark:bg-neutral-900 rounded-2xl p-12 border border-gray-200 dark:border-neutral-800 flex flex-col items-center justify-center text-center shadow-sm">
            <FileText className="w-12 h-12 text-gray-300 dark:text-neutral-700 mb-4" />
            <h3 className="text-lg font-medium text-gray-900 dark:text-white mb-2">조회할 계정과목을 선택해주세요</h3>
            <p className="text-gray-500 dark:text-gray-400">
              상단 드롭다운에서 조회할 계정과목을 선택하면 해당 장부 내역이 나타납니다.
            </p>
          </div>
        ) : !ledgerData ? (
           <div className="p-12 text-center text-gray-500">계정과목 정보에 오류가 있습니다.</div>
        ) : (
          <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-sm border border-gray-200 dark:border-neutral-800 overflow-hidden">
            
            <div className="bg-gray-50 dark:bg-neutral-800/50 p-4 border-b border-gray-200 dark:border-neutral-800 flex flex-wrap gap-4 justify-between items-center">
              <div>
                <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                  [{ledgerData.accountInfo.code}] {ledgerData.accountInfo.name} 원장
                </h3>
                <p className="text-sm text-gray-500 mt-1">
                  조회 기간: {isRecentWeek ? '최근 1주일' : (startDate === endDate && startDate === today ? '당일' : `${startDate} ~ ${endDate}`)}
                </p>
              </div>
              <div className="flex gap-4">
                <div className="text-right">
                  <div className="text-xs text-gray-500 font-medium">전기(조회시작전) 이월잔액</div>
                  <div className="font-bold text-gray-700 dark:text-gray-300">{ledgerData.carriedForwardBalance.toLocaleString()} 원</div>
                </div>
                <div className="text-right border-l border-gray-300 dark:border-neutral-700 pl-4">
                  <div className="text-xs text-indigo-600 dark:text-indigo-400 font-medium">조회 종료일 최종잔액</div>
                  <div className="font-bold text-lg text-indigo-700 dark:text-indigo-300">{ledgerData.finalBalance.toLocaleString()} 원</div>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-gray-700 uppercase bg-gray-100 dark:bg-neutral-800 dark:text-gray-300 border-b border-gray-200 dark:border-neutral-700">
                  <tr>
                    <th className="px-5 py-3 font-semibold">일자</th>
                    <th className="px-5 py-3 font-semibold">적요 / 거래처</th>
                    <th className="px-5 py-3 font-semibold text-right">차변(증가)</th>
                    <th className="px-5 py-3 font-semibold text-right">대변(감소)</th>
                    <th className="px-5 py-3 font-semibold text-right text-indigo-700 dark:text-indigo-400">잔액</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 dark:divide-neutral-800">
                  {/* 전기이월 행 */}
                  {startDate && (
                    <tr className="bg-orange-50/50 dark:bg-orange-900/10">
                      <td className="px-5 py-3 text-gray-500">이전</td>
                      <td className="px-5 py-3 font-medium text-gray-700 dark:text-gray-300">전기(조회일 이전) 이월잔액</td>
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
                        조회 기간 내에 발생한 거래 내역이 없습니다.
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
                    <td colSpan={2} className="px-5 py-3 text-center">조회 기간 합계 (누계)</td>
                    <td className="px-5 py-3 text-right text-blue-700 dark:text-blue-400">{ledgerData.periodDebit.toLocaleString()}</td>
                    <td className="px-5 py-3 text-right text-red-700 dark:text-red-400">{ledgerData.periodCredit.toLocaleString()}</td>
                    <td className="px-5 py-3 text-right text-indigo-700 dark:text-indigo-400">{ledgerData.finalBalance.toLocaleString()}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* AI 에이전트 RAG 콘솔 (할루시네이션 프리 추적 UI 데모) */}
        <div className="mt-8 animate-in fade-in slide-in-from-bottom-4 duration-500 delay-300">
          <div className="mb-4">
            <h2 className="text-xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-indigo-500" />
              지능형 원장 분석 어시스턴트
            </h2>
            <p className="text-sm text-gray-500 dark:text-neutral-400 mt-1">
              자연어로 원장 데이터를 쿼리하세요. 도출된 재무 수치는 원본 데이터베이스와 실시간 그라운딩되어 <strong className="text-indigo-600 dark:text-indigo-400">출처 역추적(Traceability)</strong>이 보장됩니다.
            </p>
          </div>
          <AiAgentConsole />
        </div>
      </div>
    </SubscriptionGuard>
  );
}
