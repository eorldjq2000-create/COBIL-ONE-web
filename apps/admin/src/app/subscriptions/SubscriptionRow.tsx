'use client';

import React from 'react';
import { ChevronDown, ChevronUp, CalendarPlus, Ban } from 'lucide-react';
import { formatKstDate } from '@/lib/kst';
import { PaymentHistory } from './PaymentHistory';

interface SubscriptionRowProps {
  sub: any;
  isExpanded: boolean;
  isProcessing: boolean;
  onToggleExpand: () => void;
  onOpenExtendModal: (uid: string) => void;
  onCancel: (uid: string, company: string) => void;
}

export function SubscriptionRow({
  sub,
  isExpanded,
  isProcessing,
  onToggleExpand,
  onOpenExtendModal,
  onCancel,
}: SubscriptionRowProps) {
  return (
    <React.Fragment>
      <tr 
        className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors cursor-pointer"
        onClick={onToggleExpand}
      >
        <td className="py-4 px-6 font-bold text-neutral-900 dark:text-white flex items-center gap-2">
          {isExpanded ? <ChevronUp className="w-4 h-4 text-neutral-400" /> : <ChevronDown className="w-4 h-4 text-neutral-400" />}
          {sub.company}
        </td>
        <td className="py-4 px-6 text-neutral-600 dark:text-neutral-300">{sub.plan}</td>
        <td className="py-4 px-6">
          <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${
            sub.status === 'ACTIVE' 
              ? 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400' 
              : sub.status === 'PENDING_CANCEL'
              ? 'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-400'
              : sub.status === 'EXPIRED'
              ? 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-400'
              : 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400'
          }`}>
            {sub.status === 'PENDING_CANCEL' ? '해지 대기' : sub.status}
          </span>
        </td>
        <td className="py-4 px-6 text-neutral-500">
          {formatKstDate(sub.expire_date, 'dots') || '-'}
        </td>
        <td className="py-4 px-6 text-neutral-500">
          {sub.last_extended_days ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 text-xs font-semibold">
              +{sub.last_extended_days}일
            </span>
          ) : '-'}
        </td>
        <td className="py-4 px-6 text-right">
          <div className="flex items-center justify-end gap-2">
            {(sub.status === 'PENDING_CANCEL' || sub.status === 'EXPIRED') && (
              <button 
                onClick={(e) => { e.stopPropagation(); onOpenExtendModal(sub.uid); }}
                disabled={isProcessing}
                className="flex items-center gap-1 px-3 py-1.5 bg-blue-100 hover:bg-blue-200 text-blue-700 dark:bg-blue-900/30 dark:hover:bg-blue-900/50 dark:text-blue-400 rounded-lg text-xs font-bold transition-colors disabled:opacity-50"
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                기한 연장
              </button>
            )}
            {sub.status === 'ACTIVE' && (
              <button 
                onClick={(e) => { e.stopPropagation(); onCancel(sub.uid, sub.company); }}
                disabled={isProcessing}
                className="flex items-center gap-1 px-3 py-1.5 bg-red-100 hover:bg-red-200 text-red-700 dark:bg-red-900/30 dark:hover:bg-red-900/50 dark:text-red-400 rounded-lg text-xs font-bold transition-colors disabled:opacity-50"
              >
                <Ban className="w-3.5 h-3.5" />
                해지 예약
              </button>
            )}
          </div>
        </td>
      </tr>
      {isExpanded && (
        <tr>
          <td colSpan={6} className="bg-neutral-50/50 dark:bg-neutral-900/30 p-0 border-b border-neutral-200 dark:border-neutral-800">
            <PaymentHistory uid={sub.uid} />
          </td>
        </tr>
      )}
    </React.Fragment>
  );
}
