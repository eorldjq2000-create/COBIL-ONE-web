'use client';

import React, { useState } from 'react';
import { Database, Clock, Fingerprint } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";

export interface GroundingMetadata {
  tableName: string;
  columnId: string;
  timestamp: string;
  confidenceScore: number;
}

interface TraceableValueProps {
  value: string | number;
  metadata: GroundingMetadata;
}

export default function TraceableValue({ value, metadata }: TraceableValueProps) {
    const { t } = useLanguage();
  const [showTooltip, setShowTooltip] = useState(false);

  return (
    <span 
      className="relative inline-flex items-center cursor-help group"
      onMouseEnter={() => setShowTooltip(true)}
      onMouseLeave={() => setShowTooltip(false)}
      onClick={() => setShowTooltip(!showTooltip)}
    >
      <span className="font-semibold text-indigo-700 dark:text-indigo-400 border-b border-dashed border-indigo-400 dark:border-indigo-600 pb-0.5 group-hover:bg-indigo-50 dark:group-hover:bg-indigo-900/30 transition-colors">
        {value}
      </span>
      
      {/* Tooltip / Popup */}
      {showTooltip && (
        <div className="absolute z-50 bottom-full left-1/2 -translate-x-1/2 mb-2 w-72 bg-white dark:bg-neutral-800 rounded-lg shadow-xl border border-indigo-100 dark:border-neutral-700 overflow-hidden animate-in fade-in slide-in-from-bottom-2 duration-200">
          <div className="bg-indigo-50 dark:bg-indigo-900/20 px-3 py-2 border-b border-indigo-100 dark:border-neutral-700 flex items-center justify-between">
            <span className="text-xs font-bold text-indigo-800 dark:text-indigo-300 flex items-center gap-1.5">
              <Database className="w-3 h-3" />
              {t('출처 데이터 그라운딩 (Grounding)')}</span>
            <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${metadata.confidenceScore > 90 ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'}`}>
              {t('신뢰도')}{metadata.confidenceScore}%
            </span>
          </div>
          <div className="p-3 space-y-2">
            <div className="flex items-start gap-2">
              <Fingerprint className="w-3.5 h-3.5 text-neutral-400 mt-0.5" />
              <div>
                <div className="text-[10px] font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">Source Table</div>
                <div className="text-xs font-mono text-neutral-800 dark:text-neutral-200">{metadata.tableName}</div>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <div className="w-3.5 h-3.5 flex items-center justify-center text-neutral-400 font-mono text-[10px] mt-0.5">{'{}'}</div>
              <div>
                <div className="text-[10px] font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">Column Field</div>
                <div className="text-xs font-mono text-neutral-800 dark:text-neutral-200">{metadata.columnId}</div>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <Clock className="w-3.5 h-3.5 text-neutral-400 mt-0.5" />
              <div>
                <div className="text-[10px] font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">Data Timestamp</div>
                <div className="text-xs font-mono text-neutral-800 dark:text-neutral-200">{metadata.timestamp}</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </span>
  );
}
