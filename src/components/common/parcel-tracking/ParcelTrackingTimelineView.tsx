'use client';

import React from 'react';
import { ParcelTrackingData } from '@/app/api/external-apis/tracking/route';
import { SyncStatus } from '@/lib/external-apis/apiProxy';

interface ParcelTrackingTimelineViewProps {
  data: ParcelTrackingData;
  syncStatus: SyncStatus;
  receiverText: string;
  syncOkText: string;
  syncDelayedText: string;
  mockActiveText: string;
}

export function ParcelTrackingTimelineView({
  data,
  syncStatus,
  receiverText,
  syncOkText,
  syncDelayedText,
  mockActiveText,
}: ParcelTrackingTimelineViewProps) {
  const syncLabel =
    syncStatus === 'SYNCED'
      ? syncOkText
      : syncStatus === 'DELAYED_FALLBACK'
      ? syncDelayedText
      : mockActiveText;

  return (
    <div className="space-y-3 bg-slate-950/60 p-4 rounded-xl border border-slate-800/80">
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-400">
          {receiverText}: <strong className="text-slate-200">{data.receiverName}</strong>
        </span>
        <span
          className={`px-2 py-0.5 rounded text-[10px] font-mono ${
            syncStatus === 'SYNCED'
              ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
              : 'bg-indigo-950 text-indigo-400 border border-indigo-800'
          }`}
        >
          {syncLabel}
        </span>
      </div>

      <div className="space-y-2 mt-2">
        {data.steps.map((step, idx) => (
          <div
            key={idx}
            className="flex items-start gap-3 text-xs border-l-2 border-blue-500/60 pl-3 py-1"
          >
            <div>
              <div className="font-semibold text-slate-200">
                {step.status} - <span className="text-blue-400">{step.location}</span>
              </div>
              <div className="text-[11px] text-slate-400">{step.description}</div>
              <div className="text-[10px] text-slate-500 font-mono mt-0.5">{step.time}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
