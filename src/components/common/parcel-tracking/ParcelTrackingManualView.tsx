'use client';

import React from 'react';

interface ParcelTrackingManualViewProps {
  manualMessage: string;
  officialSiteBtnText: string;
  manualConfirmBtnText: string;
  confirmSuccessText: string;
  hasConfirmProps: boolean;
  confirmed: boolean;
  confirming: boolean;
  onOpenOfficialSite: () => void;
  onManualConfirm: () => void;
}

export function ParcelTrackingManualView({
  manualMessage,
  officialSiteBtnText,
  manualConfirmBtnText,
  confirmSuccessText,
  hasConfirmProps,
  confirmed,
  confirming,
  onOpenOfficialSite,
  onManualConfirm,
}: ParcelTrackingManualViewProps) {
  return (
    <div className="space-y-4 bg-slate-950/60 p-4 rounded-xl border border-amber-800/50">
      <div className="text-xs text-amber-300 leading-relaxed">
        {manualMessage}
      </div>

      <div className="flex flex-col gap-2 pt-2">
        <button
          onClick={onOpenOfficialSite}
          className="w-full py-2.5 bg-amber-600 hover:bg-amber-500 text-xs font-semibold rounded-lg text-white transition-all shadow-md"
        >
          {officialSiteBtnText}
        </button>

        {hasConfirmProps && !confirmed && (
          <button
            onClick={onManualConfirm}
            disabled={confirming}
            className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold rounded-lg text-white transition-all disabled:opacity-50 shadow-md"
          >
            {confirming ? '...' : manualConfirmBtnText}
          </button>
        )}

        {confirmed && (
          <div className="text-center text-xs font-semibold text-emerald-400 py-1">
            ✓ {confirmSuccessText}
          </div>
        )}
      </div>
    </div>
  );
}
