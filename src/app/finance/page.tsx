"use client";
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { Calculator, ArrowRight, FileText, PieChart, Lock } from "lucide-react";
import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";

export default function FinanceModule() {
  const { appUser } = useAuth();
  const hasCustomPermission = appUser?.role === 'master' || appUser?.role === 'admin' || appUser?.custom_permissions?.canViewFinance !== false;

  if (appUser && !hasCustomPermission) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] p-8 text-center bg-gray-50 dark:bg-neutral-900 rounded-xl m-4">
        <Lock className="w-16 h-16 text-neutral-300 dark:text-neutral-700 mb-4" />
        <h2 className="text-xl font-bold text-neutral-800 dark:text-white mb-2">접근 권한이 없습니다</h2>
        <p className="text-neutral-500 dark:text-neutral-400">
          이 메뉴를 열람할 권한이 부여되지 않았습니다.<br/>
          최고관리자 또는 부서장에게 권한 설정을 요청하세요.
        </p>
      </div>
    );
  }

  return (
    <SubscriptionGuard moduleId="finance">
      <div className="p-8">
        <h1 className="text-3xl font-bold flex items-center gap-3 mb-6">
          <Calculator className="text-blue-500" />
          스마트 회계 & 자금 모듈
        </h1>
        
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-8">
          {/* 전표 관리 메뉴 카드 */}
          <Link href="/finance/journal-entries">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl p-6 border border-gray-200 dark:border-neutral-800 shadow-sm hover:shadow-md transition cursor-pointer group">
              <div className="flex justify-between items-start">
                <div className="p-3 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 rounded-xl">
                  <FileText className="w-8 h-8" />
                </div>
                <ArrowRight className="text-gray-300 group-hover:text-indigo-500 group-hover:translate-x-1 transition-all" />
              </div>
              <h2 className="text-xl font-bold mt-4 mb-2 text-gray-900 dark:text-white">일반전표 관리</h2>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                수기 전표 입력, 자동 전표 연동 및 분개 내역(차변/대변)을 관리합니다.
              </p>
            </div>
          </Link>

          {/* 총계정원장 */}
          <Link href="/finance/general-ledger">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl p-6 border border-gray-200 dark:border-neutral-800 shadow-sm hover:shadow-md transition cursor-pointer group">
              <div className="flex justify-between items-start">
                <div className="p-3 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-xl">
                  <PieChart className="w-8 h-8" />
                </div>
                <ArrowRight className="text-gray-300 group-hover:text-blue-500 group-hover:translate-x-1 transition-all" />
              </div>
              <h2 className="text-xl font-bold mt-4 mb-2 text-gray-900 dark:text-white">총계정원장</h2>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                계정과목별 원장 및 거래 내역(입출금 및 잔액)을 집계하여 조회합니다.
              </p>
            </div>
          </Link>
        </div>
      </div>
    </SubscriptionGuard>
  );
}
