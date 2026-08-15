'use client';

import React from 'react';
import { Factory } from 'lucide-react';

interface MobileProductionWidgetProps {
  activeProduction: { name: string; progress: number } | null;
}

export function MobileProductionWidget({ activeProduction }: MobileProductionWidgetProps) {
  if (!activeProduction) return null;

  return (
    <div className="space-y-3">
      <h2 className="text-sm font-bold text-neutral-500 uppercase tracking-wider">실시간 생산 라인</h2>
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 p-4 rounded-2xl shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Factory className="w-5 h-5 text-indigo-500" />
            <span className="font-bold text-sm text-neutral-800 dark:text-neutral-200">
              {activeProduction.name}
            </span>
          </div>
          <span className="text-xs font-bold px-2 py-0.5 bg-indigo-50 text-indigo-600 dark:bg-indigo-900/30 dark:text-indigo-400 rounded-full">
            {activeProduction.progress}%
          </span>
        </div>
        <div className="w-full h-2 bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
          <div 
            className="h-full bg-gradient-to-r from-blue-500 to-indigo-600 rounded-full transition-all duration-500" 
            style={{ width: `${activeProduction.progress}%` }} 
          />
        </div>
      </div>
    </div>
  );
}
