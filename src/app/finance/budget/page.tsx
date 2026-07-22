'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import SubscriptionGuard from '@/components/SubscriptionGuard';
import { Plus, AlertCircle, CheckCircle2, TrendingUp } from 'lucide-react';
import toast from 'react-hot-toast';
import { useLanguage } from "@/contexts/LanguageContext";

interface Budget {
  department: string;
  total_allocated: number;
  spent: number;
  remaining: number;
}

interface BudgetLog {
  id: string;
  department: string;
  amount: number;
  desc: string;
  date: string;
  status: string;
}

export default function BudgetControlPage() {
    const { t } = useLanguage();
  const { appUser } = useAuth();
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [logs, setLogs] = useState<BudgetLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [year, setYear] = useState(new Date().getFullYear().toString());

  const [showAllocateModal, setShowAllocateModal] = useState(false);
  const [newAlloc, setNewAlloc] = useState({ department: '', amount: '' });

  useEffect(() => {
    // 3개년 예산 실시간 파서 시뮬레이션
    const mockBudgets: Budget[] = [
      { department: '영업본부', total_allocated: 50000000, spent: 32000000, remaining: 18000000 },
      { department: '연구소', total_allocated: 120000000, spent: 45000000, remaining: 75000000 },
      { department: '마케팅팀', total_allocated: 30000000, spent: 29000000, remaining: 1000000 },
    ];
    const mockLogs: BudgetLog[] = [
      { id: '1', department: '연구소', amount: 1500000, desc: 'GPU 클라우드 서버 결제', date: '2026-07-18', status: 'COMPLETED' },
      { id: '2', department: '마케팅팀', amount: 4500000, desc: 'SNS 타겟 광고 집행', date: '2026-07-17', status: 'COMPLETED' },
      { id: '3', department: '영업본부', amount: 10000000, desc: '영업 대리점 간담회 개최', date: '2026-07-15', status: 'COMPLETED' },
    ];
    setBudgets(mockBudgets);
    setLogs(mockLogs);
    setIsLoading(false);
  }, []);

  const handleAllocate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAlloc.department || !newAlloc.amount) return;

    const amount = Number(newAlloc.amount);
    const newB: Budget = {
      department: newAlloc.department,
      total_allocated: amount,
      spent: 0,
      remaining: amount
    };

    setBudgets([...budgets, newB]);
    setNewAlloc({ department: '', amount: '' });
    setShowAllocateModal(false);
    toast.success('신규 예산이 정상 할당되었습니다.');
  };

  const hasCustomPermission = appUser?.role === 'master' || appUser?.role === 'admin' || appUser?.custom_permissions?.canViewFinance !== false;

  if (!hasCustomPermission) {
    return (
      <div className="p-8 flex items-center justify-center h-full min-h-[50vh]">
        <div className="bg-white dark:bg-neutral-900 p-8 rounded-xl shadow-sm text-center border border-neutral-200 dark:border-neutral-800">
          <AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-4" />
          <h2 className="text-xl font-bold text-gray-800 dark:text-white mb-2">{t('접근 권한이 없습니다')}</h2>
          <p className="text-gray-500 dark:text-neutral-400">{t('스마트 회계 및 세무 모듈에 접근할 수 있는 권한이 없습니다.')}</p>
        </div>
      </div>
    );
  }

  return (
    <SubscriptionGuard moduleId="finance">
      <div className="p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                  <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
                    <TrendingUp className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
                    {t('예산 통제 대시보드')}</h1>
                  <p className="text-gray-500 dark:text-neutral-400 mt-1">{t('부서별 예산 한도 설정 및 실시간 지출 트랜잭션 추적')}</p>
                </div>
                <div className="flex gap-3">
                  <select
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                    className="px-4 py-2 bg-white dark:bg-neutral-800 border border-gray-200 dark:border-neutral-700 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                  >
                    <option value="2025">{t('2025년')}</option>
                    <option value="2026">{t('2026년')}</option>
                  </select>
                  <button
                    onClick={() => setShowAllocateModal(true)}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg flex items-center gap-2 transition text-sm font-medium"
                  >
                    <Plus className="w-4 h-4" />
                    {t('신규 예산 할당')}</button>
                </div>
              </div>

              {isLoading ? (
                <div className="h-64 flex items-center justify-center">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {budgets.map((b) => {
                    const usagePercent = b.total_allocated > 0 ? (b.spent / b.total_allocated) * 100 : 0;
                    const isExceeded = b.remaining < 0;
                    const isWarning = usagePercent >= 80 && usagePercent <= 100;

                    return (
                      <div key={b.department} className="bg-white dark:bg-neutral-800 rounded-2xl p-6 shadow-sm border border-gray-100 dark:border-neutral-700/50 hover:shadow-md transition">
                        <div className="flex justify-between items-start mb-4">
                          <h3 className="text-lg font-bold text-gray-800 dark:text-white">{b.department}</h3>
                          {isExceeded ? (
                            <span className="px-2.5 py-1 bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400 text-xs font-semibold rounded-full flex items-center gap-1">
                              <AlertCircle className="w-3 h-3" /> {t('초과')}</span>
                          ) : isWarning ? (
                            <span className="px-2.5 py-1 bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400 text-xs font-semibold rounded-full">
                              {t('주의 (80% 이상)')}</span>
                          ) : (
                            <span className="px-2.5 py-1 bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 text-xs font-semibold rounded-full flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" /> {t('안정')}</span>
                          )}
                        </div>

                        <div className="space-y-4">
                          <div>
                            <div className="flex justify-between text-sm mb-1">
                              <span className="text-gray-500 dark:text-neutral-400">{t('예산 소진율')}</span>
                              <span className={`font-semibold ${isExceeded ? 'text-red-600 dark:text-red-400' : 'text-gray-700 dark:text-gray-300'}`}>
                                {usagePercent.toFixed(1)}%
                              </span>
                            </div>
                            <div className="w-full bg-gray-100 dark:bg-neutral-700 rounded-full h-2.5 overflow-hidden">
                              <div
                                className={`h-2.5 rounded-full ${isExceeded ? 'bg-red-500' : isWarning ? 'bg-yellow-500' : 'bg-indigo-500'}`}
                                style={{ width: `${Math.min(usagePercent, 100)}%` }}
                              ></div>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-4 pt-2 border-t border-gray-100 dark:border-neutral-700">
                            <div>
                              <p className="text-xs text-gray-500 dark:text-neutral-400 mb-1">{t('할당 예산')}</p>
                              <p className="font-semibold text-gray-800 dark:text-white">₩{b.total_allocated.toLocaleString()}</p>
                            </div>
                            <div>
                              <p className="text-xs text-gray-500 dark:text-neutral-400 mb-1">{t('잔여 예산')}</p>
                              <p className={`font-semibold ${isExceeded ? 'text-red-600 dark:text-red-400' : 'text-indigo-600 dark:text-indigo-400'}`}>
                                ₩{b.remaining.toLocaleString()}
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {budgets.length === 0 && (
                    <div className="col-span-full py-12 text-center text-gray-500 dark:text-neutral-400 bg-white dark:bg-neutral-800 rounded-2xl border border-dashed border-gray-200 dark:border-neutral-700">
                      {t('할당된 예산 데이터가 없습니다. 우측 상단의 [신규 예산 할당] 버튼을 눌러 부서별 예산을 설정하세요.')}</div>
                  )}
                </div>
              )}
            </div>

      {showAllocateModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white dark:bg-neutral-800 rounded-2xl w-full max-w-md shadow-xl overflow-hidden">
            <div className="p-6 border-b border-gray-100 dark:border-neutral-700">
              <h2 className="text-xl font-bold text-gray-900 dark:text-white">{t('신규 예산 할당')}</h2>
              <p className="text-sm text-gray-500 mt-1">{t('부서별 연간 예산을 설정합니다.')}</p>
            </div>
            <form onSubmit={handleAllocate} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('부서명')}</label>
                <input
                  type="text"
                  required
                  value={newAlloc.department}
                  onChange={e => setNewAlloc({...newAlloc, department: e.target.value})}
                  className="w-full px-4 py-2 border border-gray-300 dark:border-neutral-600 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none bg-transparent dark:text-white"
                  placeholder={t('예: 영업본부')}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('할당 금액 (원)')}</label>
                <input
                  type="number"
                  required
                  value={newAlloc.amount}
                  onChange={e => setNewAlloc({...newAlloc, amount: e.target.value})}
                  className="w-full px-4 py-2 border border-gray-300 dark:border-neutral-600 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none bg-transparent dark:text-white"
                  placeholder={t('예: 50000000')}
                />
              </div>
              <div className="pt-4 flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowAllocateModal(false)}
                  className="flex-1 px-4 py-2 border border-gray-300 dark:border-neutral-600 text-gray-700 dark:text-gray-300 rounded-lg hover:bg-gray-50 dark:hover:bg-neutral-700 transition"
                >
                  {t('취소')}</button>
                <button
                  type="submit"
                  className="flex-1 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition"
                >
                  {t('저장')}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </SubscriptionGuard>
  );
}
