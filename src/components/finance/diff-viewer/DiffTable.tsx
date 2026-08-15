"use client";

import React from "react";
import { RefreshCw } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface DiffTableProps {
  isLoading: boolean;
  serverData: any;
  localData: any;
  allKeys: string[];
}

export default function DiffTable({
  isLoading,
  serverData,
  localData,
  allKeys,
}: DiffTableProps) {
  const { t } = useLanguage();

  const renderValue = (val: any) => {
    if (val === undefined || val === null) return <span className="text-gray-400 italic">null</span>;
    if (typeof val === 'object') return JSON.stringify(val);
    return String(val);
  };

  return (
    <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl overflow-hidden shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm border-collapse">
          <thead>
            <tr className="bg-gray-50 dark:bg-neutral-800/50 border-b border-gray-200 dark:border-neutral-800">
              <th className="px-4 py-3 font-semibold text-gray-700 dark:text-gray-300 w-1/4">{t('필드명 (항목)')}</th>
              <th className="px-4 py-3 font-semibold text-indigo-700 dark:text-indigo-400 w-3/8">
                <div className="flex items-center gap-2">
                  {t('내 기기 데이터')} <span className="text-[10px] bg-indigo-100 dark:bg-indigo-900/50 px-1.5 py-0.5 rounded-full text-indigo-600 dark:text-indigo-300">Local</span>
                </div>
              </th>
              <th className="px-4 py-3 font-semibold text-emerald-700 dark:text-emerald-400 w-3/8">
                <div className="flex items-center gap-2">
                  {t('서버 최신 데이터')} <span className="text-[10px] bg-emerald-100 dark:bg-emerald-900/50 px-1.5 py-0.5 rounded-full text-emerald-600 dark:text-emerald-300">Server</span>
                </div>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-neutral-800">
            {isLoading ? (
              <tr>
                <td colSpan={3} className="px-4 py-8 text-center text-gray-500">
                  <div className="flex items-center justify-center gap-2">
                    <RefreshCw className="w-4 h-4 animate-spin" /> {t('불러오는 중...')}
                  </div>
                </td>
              </tr>
            ) : (
              allKeys.map(key => {
                const localVal = localData[key];
                const serverVal = serverData ? serverData[key] : undefined;
                
                const localStr = typeof localVal === 'object' && localVal !== null ? JSON.stringify(localVal) : String(localVal);
                const serverStr = typeof serverVal === 'object' && serverVal !== null ? JSON.stringify(serverVal) : String(serverVal);
                
                const isDiff = localVal !== undefined && serverVal !== undefined && localStr !== serverStr;
                
                return (
                  <tr key={key} className={`transition-colors ${isDiff ? 'bg-red-50/50 dark:bg-red-900/10' : 'hover:bg-gray-50 dark:hover:bg-neutral-800/30'}`}>
                    <td className="px-4 py-3 font-mono text-xs text-gray-600 dark:text-gray-400">{key}</td>
                    <td className={`px-4 py-3 break-all ${isDiff ? 'font-bold text-red-600 dark:text-red-400' : 'text-gray-700 dark:text-gray-300'}`}>
                      {renderValue(localVal)}
                    </td>
                    <td className={`px-4 py-3 break-all ${isDiff ? 'font-bold text-emerald-600 dark:text-emerald-400' : 'text-gray-700 dark:text-gray-300'}`}>
                      {renderValue(serverVal)}
                    </td>
                  </tr>
                );
              })
            )}
            {!isLoading && !serverData && (
              <tr>
                <td colSpan={3} className="px-4 py-4 text-center text-sm text-gray-400 italic">
                  {t('서버에 해당 문서가 존재하지 않습니다. (새로 생성됨)')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
