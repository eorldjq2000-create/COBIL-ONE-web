"use client";
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { Calculator, ArrowRight, FileText, PieChart } from "lucide-react";
import Link from "next/link";

export default function FinanceModule() {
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

          {/* 총계정원장 (준비 중) */}
          <div className="bg-gray-50 dark:bg-neutral-800/50 rounded-2xl p-6 border border-gray-200 dark:border-neutral-800 opacity-70">
            <div className="flex justify-between items-start">
              <div className="p-3 bg-gray-200 dark:bg-neutral-700 text-gray-500 rounded-xl">
                <PieChart className="w-8 h-8" />
              </div>
            </div>
            <h2 className="text-xl font-bold mt-4 mb-2 text-gray-900 dark:text-white">총계정원장 (예정)</h2>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              계정과목별 원장 및 거래 내역을 집계합니다. (전표 입력 연동 후 활성화)
            </p>
          </div>
        </div>
      </div>
    </SubscriptionGuard>
  );
}
