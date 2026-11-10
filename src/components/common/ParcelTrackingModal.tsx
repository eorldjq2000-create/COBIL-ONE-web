'use client';

import React from 'react';
import {
  ParcelTrackingModalProps,
  trackingTexts,
} from './parcel-tracking/types';
import { useParcelTracking } from './parcel-tracking/useParcelTracking';
import { ParcelTrackingManualView } from './parcel-tracking/ParcelTrackingManualView';
import { ParcelTrackingTimelineView } from './parcel-tracking/ParcelTrackingTimelineView';

export function ParcelTrackingModal(props: ParcelTrackingModalProps) {
  const { lang = 'ko', onClose } = props;
  const t = lang === 'en' ? trackingTexts.en : trackingTexts.ko;

  const {
    invoice,
    setInvoice,
    courier,
    setCourier,
    loading,
    confirming,
    manualMode,
    manualMessage,
    notConnected,
    notConnectedText,
    confirmed,
    data,
    syncStatus,
    hasConfirmProps,
    handleTrack,
    handleManualConfirm,
    openOfficialSite,
    carrierList,
  } = useParcelTracking(props);

  return (
    <div className="p-6 bg-slate-900 border border-slate-700/80 rounded-2xl max-w-lg w-full text-slate-100 space-y-4 shadow-2xl backdrop-blur-xl">
      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
        <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
          <span>📦</span> {t.title}
        </h3>
        {onClose && (
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white text-sm"
          >
            ✕
          </button>
        )}
      </div>

      <div className="flex items-center gap-2">
        <select
          value={courier}
          onChange={(e) => setCourier(e.target.value)}
          className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-200"
        >
          {carrierList && carrierList.length > 0 ? (
            carrierList.map((c) => (
              <option key={c.id || c.code} value={c.code.toLowerCase()}>
                {c.code}
              </option>
            ))
          ) : (
            <>
              <option value="cjlogistics">{t.courierCj}</option>
              <option value="epost">{t.courierPost}</option>
              <option value="lotte">{t.courierLotte}</option>
              <option value="hanjin">{t.courierHanjin}</option>
              <option value="logen">{t.courierLogen}</option>
              <option value="dhl">{t.courierDhl}</option>
              <option value="fedex">{t.courierFedex}</option>
            </>
          )}
        </select>
        <input
          type="text"
          value={invoice}
          onChange={(e) => setInvoice(e.target.value)}
          placeholder={t.invoicePlaceholder}
          className="flex-1 bg-slate-800/90 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-blue-500"
        />
        <button
          onClick={handleTrack}
          disabled={loading}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-xs font-semibold rounded-lg text-white transition-all disabled:opacity-50"
        >
          {loading ? '...' : t.btnSearch}
        </button>
      </div>

      {manualMode && (
        <ParcelTrackingManualView
          manualMessage={manualMessage}
          officialSiteBtnText={t.officialSiteBtn}
          manualConfirmBtnText={t.manualConfirmBtn}
          confirmSuccessText={t.confirmSuccess}
          hasConfirmProps={hasConfirmProps}
          confirmed={confirmed}
          confirming={confirming}
          onOpenOfficialSite={openOfficialSite}
          onManualConfirm={handleManualConfirm}
        />
      )}

      {notConnected && !manualMode && (
        <div className="p-4 bg-slate-800/60 rounded-xl border border-slate-700/60 text-xs text-slate-400 text-center leading-relaxed">
          {notConnectedText}
        </div>
      )}

      {data && !manualMode && !notConnected && (
        <ParcelTrackingTimelineView
          data={data}
          syncStatus={syncStatus}
          receiverText={t.receiver}
          syncOkText={t.syncOk}
          syncDelayedText={t.syncDelayed}
          mockActiveText={t.mockActive}
        />
      )}
    </div>
  );
}
