"use client";
import { toast } from 'sonner';

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { Plus, ArrowLeft, Lock, Search, Filter, Calendar, ArrowDownUp, Download, Printer, Upload, ScanText, Info } from "lucide-react";
import Link from "next/link";
import JournalEntryForm from "@/components/finance/JournalEntryForm";
import { useAuth } from '@/contexts/AuthContext';
import { auth } from '@/lib/firebase';
import * as XLSX from 'xlsx';
import { parseExcelFile, downloadModuleExcelTemplate } from '@/lib/excelUtils';
import { useLanguage } from "@/contexts/LanguageContext";
import MobileERPWrapper from "@/components/mobile/MobileERPWrapper";

function JournalEntriesContent() {
    const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const hasCustomPermission = appUser?.role === 'master' || appUser?.role === 'admin' || appUser?.custom_permissions?.canViewFinance !== false;
  
  const [showForm, setShowForm] = useState(false);
  const [allEntries, setAllEntries] = useState<any[]>([]);
  const [filteredEntries, setFilteredEntries] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  
  const [ocrFile, setOcrFile] = useState<File | null>(null);
  const [ocrInitialData, setOcrInitialData] = useState<any>(null);

  // 필터 상태
  const today = new Date().toISOString().split('T')[0];
  const [startDate, setStartDate] = useState(today); // 당일이 기본
  const [endDate, setEndDate] = useState(today);
  const [isRecentWeek, setIsRecentWeek] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [monthInput, setMonthInput] = useState('');

  // URL Search Params (highlight 쿼리 추적)
  const searchParams = useSearchParams();
  const highlightId = searchParams.get('highlight');
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  useEffect(() => {
    if (highlightId) {
      setHighlightedId(highlightId);
      // 필터 날짜 범위를 전체로 확장하여 대상 전표가 필터링에 걸려 숨겨지지 않도록 방지
      setStartDate('');
      setEndDate('');
      setIsRecentWeek(false);
      setMonthInput('');
    }
  }, [highlightId]);

  useEffect(() => {
    if (highlightedId && filteredEntries.length > 0) {
      const timer = setTimeout(() => {
        const targetEl = document.getElementById(`journal-row-${highlightedId}`);
        if (targetEl) {
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [highlightedId, filteredEntries]);

  useEffect(() => {
    if (appUser?.company_code) {
      loadEntries();
    }
  }, [appUser?.company_code]);

  const loadEntries = async () => {
    if (!appUser?.company_code) return;
    setIsLoading(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/finance/journal-entries', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Failed to load journal entries');
      const data = await res.json();
      setAllEntries(data.entries || []);
    } catch (error) {
      console.error(error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let result = [...allEntries];
    
    // 키워드 검색
    if (keyword) {
      const lowerKw = keyword.toLowerCase();
      result = result.filter(e => 
        (e.description && e.description.toLowerCase().includes(lowerKw)) ||
        (e.client_name && e.client_name.toLowerCase().includes(lowerKw)) ||
        (e.project_name && e.project_name.toLowerCase().includes(lowerKw)) ||
        (e.creator_name && e.creator_name.toLowerCase().includes(lowerKw))
      );
    }
    
    // 날짜 필터 로직
    let filterStart = startDate;
    let filterEnd = endDate;
    
    if (isRecentWeek) {
      const weekAgo = new Date();
      weekAgo.setDate(weekAgo.getDate() - 7);
      filterStart = weekAgo.toISOString().split('T')[0];
      filterEnd = today;
    }
    
    if (filterStart) {
      result = result.filter(e => e.date >= filterStart);
    }
    if (filterEnd) {
      result = result.filter(e => e.date <= filterEnd);
    }
    
    // 정렬 (날짜 기준, 날짜가 같으면 created_at 기준)
    result.sort((a: any, b: any) => {
      const dateA = new Date(a.date).getTime();
      const dateB = new Date(b.date).getTime();
      
      if (dateA !== dateB) {
         return sortOrder === 'desc' ? dateB - dateA : dateA - dateB;
      }
      
      // 날짜가 같을 경우 생성 시간 기준
      const timeA = new Date(a.created_at || 0).getTime() || 0;
      const timeB = new Date(b.created_at || 0).getTime() || 0;
      return sortOrder === 'desc' ? timeB - timeA : timeA - timeB;
    });
    
    setFilteredEntries(result);
  }, [allEntries, startDate, endDate, isRecentWeek, keyword, sortOrder]);

  const handleMonthChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const monthVal = e.target.value;
    setMonthInput(monthVal);
    setIsRecentWeek(false);
    
    if (monthVal) {
      const [year, month] = monthVal.split('-');
      const firstDay = new Date(Number(year), Number(month) - 1, 1);
      const lastDay = new Date(Number(year), Number(month), 0);
      
      // timezone offset 문제 방지를 위해 로컬 날짜 문자열 만들기
      const toLocalISOString = (d: Date) => {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
      };
      
      setStartDate(toLocalISOString(firstDay));
      setEndDate(toLocalISOString(lastDay));
    } else {
      // 월 선택 해제 시 당일로 복귀
      setStartDate(today);
      setEndDate(today);
    }
  };

  const handleRecentWeekToggle = (e: React.ChangeEvent<HTMLInputElement>) => {
    const checked = e.target.checked;
    setIsRecentWeek(checked);
    if (checked) {
      setMonthInput(''); // 체크 시 월별 검색 초기화
    } else {
      // 체크 해제 시 당일로 복귀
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

  const toggleSortOrder = () => {
    setSortOrder(prev => prev === 'desc' ? 'asc' : 'desc');
  };


  const handleFinanceExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    try {
      const data = await parseExcelFile(e);
      if (!data || data.length === 0) {
        toast.error("업로드할 데이터가 없습니다.");
        return;
      }
      
      // 날짜 + 적요 단위로 그룹핑 (동일 전표로 인식)
      const entryGroups: Record<string, { date: string, description: string, lines: any[], client_name: string }> = {};
      
      data.forEach((row) => {
        const date = String(row['날짜'] || row['date'] || '').trim();
        const description = String(row['적요'] || row['description'] || '').trim();
        const account_name = String(row['계정과목'] || row['account_name'] || '').trim();
        const debit = Number(row['차변금액'] || row['debit']) || 0;
        const credit = Number(row['대변금액'] || row['credit']) || 0;
        const client_name = String(row['거래처'] || row['client_name'] || '').trim();

        if (date && description && account_name && (debit > 0 || credit > 0)) {
          const key = `${date}_${description}`;
          if (!entryGroups[key]) {
            entryGroups[key] = { date, description, lines: [], client_name };
          }
          entryGroups[key].lines.push({ account_name, debit, credit });
          // 만약 거래처 정보가 추가로 발견되면 병합
          if (client_name && !entryGroups[key].client_name) {
            entryGroups[key].client_name = client_name;
          }
        }
      });
      
      const validEntries: any[] = [];
      let errorCount = 0;

      Object.values(entryGroups).forEach(group => {
        const totalDebit = group.lines.reduce((s, l) => s + l.debit, 0);
        const totalCredit = group.lines.reduce((s, l) => s + l.credit, 0);
        if (totalDebit === totalCredit && totalDebit > 0) {
          validEntries.push(group);
        } else {
          errorCount++;
        }
      });

      if (errorCount > 0) {
        toast.warning(`${errorCount}건의 전표는 차대변 합계 불일치 또는 금액 누락으로 제외되었습니다.`);
      }

      if (validEntries.length > 0) {
        toast.loading("데이터를 업로드하는 중입니다...", { id: "finance-upload" });
        const res = await fetch('/api/finance/journal-entries', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(validEntries)
        });
        const result = await res.json();
        toast.dismiss("finance-upload");
        if (result.success) {
          toast.success(`총 ${validEntries.length}건의 전표가 업로드되었습니다.`);
          loadEntries();
        } else {
          toast.error(result.error || "업로드 실패");
        }
      } else {
        toast.error("유효한 전표 데이터(차대변 일치)를 찾을 수 없습니다.");
      }
    } catch (err) {
      console.error(err);
      toast.error("엑셀 파일 파싱 중 오류가 발생했습니다.");
    }
  };

  // 엑셀 다운로드
  const downloadExcel = () => {
    const rows = filteredEntries.map(e => ({
      날짜: e.date,
      계정과목: e.lines?.map((l: any) => l.account_name).filter(Boolean).join(' / ') || '',
      차변합계: e.lines?.filter((l: any) => l.debit > 0).reduce((s: number, l: any) => s + (l.debit || 0), 0) || '',
      대변합계: e.lines?.filter((l: any) => l.credit > 0).reduce((s: number, l: any) => s + (l.credit || 0), 0) || '',
      적요: e.description || '',
      거래처: e.client_name || '',
      프로젝트: e.project_name || '',
      작성자: e.creator_name || '',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '일반전표');
    XLSX.writeFile(wb, `일반전표_${new Date().toISOString().slice(0,10)}.xlsx`);
  };

  if (appUser && !hasCustomPermission) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] p-8 text-center bg-gray-50 dark:bg-neutral-900 rounded-xl m-4">
        <Lock className="w-16 h-16 text-neutral-300 dark:text-neutral-700 mb-4" />
        <h2 className="text-xl font-bold text-neutral-800 dark:text-white mb-2">{t('접근 권한이 없습니다')}</h2>
        <p className="text-neutral-500 dark:text-neutral-400">
          {t('이 메뉴를 열람할 권한이 부여되지 않았습니다.')}<br/>
          {t('최고관리자 또는 부서장에게 권한 설정을 요청하세요.')}</p>
      </div>
    );
  }

  return (
    <MobileERPWrapper title={t('mod.finance')}>
      <SubscriptionGuard moduleId="finance">
        <div className="p-4 sm:p-8 max-w-7xl mx-auto">
          <div className="flex items-center gap-4 mb-6">
            <Link href="/finance" className="p-2 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-full transition">
              <ArrowLeft className="w-6 h-6 text-gray-500" />
            </Link>
            <h1 className="text-3xl font-bold flex-1 text-gray-900 dark:text-white">{t('일반전표 관리')}</h1>
          <div className="flex items-center gap-2 no-print">
            <button onClick={() => downloadModuleExcelTemplate('FINANCE')} className="px-3 py-2 border border-gray-300 text-gray-700 hover:bg-gray-50 font-medium rounded-lg flex items-center gap-2">               <Download className="w-4 h-4" /> {t('양식')}</button>             <label className="px-3 py-2 border border-indigo-300 text-indigo-700 bg-indigo-50 hover:bg-indigo-100 cursor-pointer font-medium rounded-lg flex items-center gap-2 transition-colors">               <Upload className="w-4 h-4" /> {t('업로드')}<input type="file" accept=".xlsx, .xls" className="hidden" onChange={handleFinanceExcelUpload} />             </label>
            <button onClick={() => window.print()}
              className="px-3 py-2 border border-gray-400 text-gray-600 hover:bg-gray-50 font-medium rounded-lg flex items-center gap-2">
              {t('프린트')}</button>
            <div className="flex items-center gap-2">
              <div className="flex flex-col items-end mr-2">
                <span className="text-[10px] text-gray-500 font-bold uppercase">{t('잔여 토큰')}</span>
                <span className="text-sm font-black text-amber-500">{appUser?.ai_token_balance?.toLocaleString() || 0}</span>
              </div>
              <label className="px-4 py-2 bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-900/30 dark:text-blue-400 border border-blue-200 dark:border-blue-800 rounded-lg text-sm font-bold flex items-center gap-2 cursor-pointer transition-colors shadow-sm">
                <ScanText className="w-4 h-4" />
                {t('영수증 스캔 (OCR)')}
                <input 
                  type="file" 
                  accept="image/*" 
                  capture="environment" 
                  className="hidden" 
                  onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;

                  // [Phase 13.0] 오프라인 10코인 방어 (OCR Bypass)
                  if (!navigator.onLine) {
                    toast.warning('현재 오프라인 상태이므로 AI 자동 인식이 불가능합니다. 수기로 금액을 입력해주세요.', { duration: 5000 });
                    setOcrFile(file);
                    setOcrInitialData(null);
                    setShowForm(true);
                    e.target.value = '';
                    return;
                  }

                  const loadingToast = toast.loading('영수증을 스캔하는 중입니다...', { id: 'ocr-loading' });
                  let smartLoadingInterval: NodeJS.Timeout;
                  const loadingTexts = ["서버와 통신 중입니다...", "AI 분석 결과를 기다리고 있습니다...", "거의 다 되었습니다..."];
                  let textIndex = 0;
                  
                  smartLoadingInterval = setInterval(() => {
                    textIndex = (textIndex + 1) % loadingTexts.length;
                    toast.loading(loadingTexts[textIndex], { id: 'ocr-loading' });
                  }, 2500);

                  try {
                    const token = await auth.currentUser?.getIdToken();
                    const formData = new FormData();
                    formData.append('file', file);
                    formData.append('companyCode', appUser?.company_code || '');
                    const res = await fetch('/api/finance/journal/ocr', {
                      method: 'POST',
                      headers: {
                        'Authorization': `Bearer ${token}`,
                        'Idempotency-Key': crypto.randomUUID()
                      },
                      body: formData
                    });
                    const data = await res.json();
                    if (!res.ok) throw new Error(data.error || 'OCR failed');
                    
                    toast.dismiss('ocr-loading');
                    clearInterval(smartLoadingInterval);
                    toast.success('스캔 성공! 내용을 확인 후 등록해주세요.');
                    
                    setOcrFile(file);
                    setOcrInitialData(data.ocrData);
                    setShowForm(true);
                  } catch (err: any) {
                    console.error(err);
                    clearInterval(smartLoadingInterval);
                    toast.error(err.message || '영수증 스캔 중 오류가 발생했습니다.', { id: 'ocr-loading' });
                  } finally {
                    if (e.target) e.target.value = '';
                  }
                }} 
              />
              </label>
              <div className="group relative">
                <Info className="w-4 h-4 text-gray-400 cursor-help" />
                <div className="absolute right-0 top-full mt-2 w-64 p-2 bg-gray-900 text-white text-xs rounded-lg opacity-0 group-hover:opacity-100 transition pointer-events-none z-10 shadow-lg">
                  {t('영수증을 스캔하면 AI가 금액, 상호명 등을 추출합니다. (10 토큰 차감)')}
                </div>
              </div>
            </div>
            {!showForm && (
              <button
                onClick={() => {
                  setOcrFile(null);
                  setOcrInitialData(null);
                  setShowForm(true);
                }}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-medium rounded-lg flex items-center gap-2 shadow-sm"
              >
                <Plus className="w-4 h-4" />
                {t('전표 등록')}</button>
            )}
          </div>
        </div>

        {showForm ? (
          <div className="mb-8">
            <JournalEntryForm 
              ocrFile={ocrFile}
              initialData={ocrInitialData}
              onSuccess={() => {
                setShowForm(false);
                setOcrFile(null);
                setOcrInitialData(null);
                loadEntries();
              }}
              onCancel={() => {
                setShowForm(false);
                setOcrFile(null);
                setOcrInitialData(null);
              }}
            />
          </div>
        ) : (
          <>
            {/* 상단 검색 및 필터 바 */}
            <div className="bg-white dark:bg-neutral-900 rounded-2xl p-4 mb-6 border border-gray-200 dark:border-neutral-800 shadow-sm flex flex-col lg:flex-row lg:items-center gap-4 justify-between">
              
              <div className="flex flex-wrap items-center gap-4">
                {/* 월별 검색 */}
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-gray-500" />
                  <input 
                    type="month"
                    value={monthInput}
                    onChange={handleMonthChange}
                    className="px-3 py-1.5 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent focus:ring-2 focus:ring-indigo-500 outline-none"
                  />
                </div>
                
                {/* 퀵 필터 (당일, 최근 1주일) */}
                <div className="flex items-center gap-3 border-l border-gray-200 dark:border-neutral-700 pl-4">
                  <button 
                    onClick={handleSetToday}
                    className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${(!isRecentWeek && !monthInput && startDate === today && endDate === today) ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-400' : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-neutral-800'}`}
                  >
                    {t('당일')}</button>
                  <label className="flex items-center gap-2 text-sm font-medium text-gray-700 dark:text-gray-300 cursor-pointer">
                    <input 
                      type="checkbox"
                      checked={isRecentWeek}
                      onChange={handleRecentWeekToggle}
                      className="w-4 h-4 text-indigo-600 rounded border-gray-300 focus:ring-indigo-500 cursor-pointer"
                    />
                    {t('최근 1주일')}</label>
                </div>
              </div>

              <div className="flex items-center gap-3">
                {/* 검색 바 */}
                <div className="relative">
                  <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input 
                    type="text"
                    placeholder={t('적요, 거래처, 작성자 검색...')}
                    value={keyword}
                    onChange={(e) => setKeyword(e.target.value)}
                    className="pl-9 pr-4 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent focus:ring-2 focus:ring-indigo-500 outline-none w-64"
                  />
                </div>
                
                {/* 정렬 버튼 */}
                <button
                  onClick={toggleSortOrder}
                  className="p-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-neutral-800 flex items-center gap-2"
                  title={t('정렬 변경 (최신순/과거순)')}
                >
                  <ArrowDownUp className="w-4 h-4" />
                  <span className="text-sm font-medium">{sortOrder === 'desc' ? '최신순' : '과거순'}</span>
                </button>
              </div>

            </div>

            <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-sm border border-gray-200 dark:border-neutral-800 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-gray-700 uppercase bg-gray-50 dark:bg-neutral-800 dark:text-gray-300 border-b border-gray-200 dark:border-neutral-800">
                    <tr>
                      <th className="px-6 py-4 font-semibold">{t('일자')}</th>
                      <th className="px-6 py-4 font-semibold">{t('유형')}</th>
                      <th className="px-6 py-4 font-semibold">{t('적요 (거래내용)')}</th>
                      <th className="px-6 py-4 font-semibold text-right">{t('금액')}</th>
                      <th className="px-6 py-4 font-semibold">{t('거래처/프로젝트')}</th>
                      <th className="px-6 py-4 font-semibold text-center">{t('작성자')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200 dark:divide-neutral-800">
                    {isLoading ? (
                      <tr>
                        <td colSpan={6} className="px-6 py-8 text-center text-gray-500">{t('데이터를 불러오는 중입니다...')}</td>
                      </tr>
                    ) : filteredEntries.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-6 py-12 text-center">
                          <Filter className="w-8 h-8 text-gray-300 mx-auto mb-3" />
                          <p className="text-gray-500">{t('해당 조건에 맞는 전표가 없습니다.')}</p>
                        </td>
                      </tr>
                    ) : filteredEntries.map(entry => {
                      // 유형 추정 (단식부기 포맷 적용)
                      const isSimpleFormat = entry.type === 'MANUAL' && entry.lines?.length === 2 && entry.lines.some((l:any)=> l.account_code?.startsWith('10'));
                      let displayType = '대체';
                      let typeColor = 'bg-gray-100 text-gray-800 dark:bg-neutral-800 dark:text-gray-300';
                      
                      if (isSimpleFormat) {
                        const payLine = entry.lines.find((l:any) => l.account_code?.startsWith('10'));
                        if (payLine) {
                          if (payLine.credit > 0) {
                            displayType = '출금';
                            typeColor = 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400';
                          } else if (payLine.debit > 0) {
                            displayType = '입금';
                            typeColor = 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400';
                          }
                        }
                      }

                      const isHighlighted = highlightedId === entry.id;
                      return (
                        <tr 
                          key={entry.id} 
                          id={`journal-row-${entry.id}`}
                          className={`transition-all duration-500 ${
                            isHighlighted 
                              ? 'bg-amber-100/80 dark:bg-amber-900/40 ring-2 ring-amber-500 font-bold scale-[1.01] shadow-md' 
                              : 'hover:bg-gray-50 dark:hover:bg-neutral-800/50'
                          }`}
                        >
                          <td className="px-6 py-4 whitespace-nowrap text-gray-600 dark:text-gray-400">{entry.date}</td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <span className={`px-2.5 py-1 text-xs font-medium rounded-full ${typeColor}`}>
                              {displayType}
                            </span>
                          </td>
                          <td className="px-6 py-4 font-medium text-gray-900 dark:text-white max-w-[200px] truncate" title={entry.description}>
                            {entry.description}
                          </td>
                          <td className="px-6 py-4 text-right font-bold text-gray-900 dark:text-white">
                            {(entry.total_amount || 0).toLocaleString()}
                          </td>
                          <td className="px-6 py-4 text-gray-600 dark:text-gray-400 text-xs">
                            {entry.client_name && <div>{entry.client_name}</div>}
                            {entry.project_name && <div className="text-gray-400">[{entry.project_name}]</div>}
                          </td>
                          <td className="px-6 py-4 text-center text-gray-500 text-xs">
                            {entry.creator_name || '시스템'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>
    </SubscriptionGuard>
  </MobileERPWrapper>
  );
}

export default function JournalEntriesPage() {
  return (
    <Suspense fallback={
      <div className="p-8 text-center text-sm text-neutral-400">
        전표 목록을 불러오는 중...
      </div>
    }>
      <JournalEntriesContent />
    </Suspense>
  );
}