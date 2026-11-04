'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { X, AlertTriangle, RefreshCw } from 'lucide-react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { formatKstDate } from '@/lib/kst';
import { getRouteLocale } from '@/utils/locale';
import { canShipEdi } from '@/components/SCM/edi/ediAccess.logic';
import { outboundMessageFor } from '@/components/SCM/edi/ediOutbound.logic';
import type { ShipmentAsnRow } from '@/components/sales/frames/shipmentAsnRows.logic';
import { useAsnPreview } from '@/hooks/scm/useAsnPreview';
import { missingInfo, previewErrorText, lotText, buttonsFor, transportText } from './asnPreview.logic';

interface AsnPreviewModalProps {
  row: ShipmentAsnRow | null;
  open: boolean;
  onClose: () => void;
  onFinished: () => void;
}

export default function AsnPreviewModal({ row, open, onClose, onFinished }: AsnPreviewModalProps) {
  const { t, lang } = useLanguage();
  const { appUser } = useAuth();
  const canShip = canShipEdi(appUser);
  const { state, loadPreview, sendNow, exportPortal, portalDone } = useAsnPreview(row, open, canShip, () => {});

  useEffect(() => {
    if (state.phase === 'SENT') {
      const msg = state.outcome?.mock ? t('ASN 을 보냈습니다 (시험 전송)') : state.exported ? t('포털 입력을 완료로 표시했습니다') : t('ASN 을 보냈습니다');
      toast.success(msg);
      onFinished();
      onClose();
    }
  }, [state.phase, state.outcome?.mock, state.exported, t, onFinished, onClose]);

  if (!open || !row) return null;

  const buttons = buttonsFor(row.partner?.transport || '', state, canShip);
  const routeLocale = getRouteLocale(lang);
  const shippedDateStr = row.shipped_at_ms ? formatKstDate(row.shipped_at_ms) : '—';
  const uniqueMissing = Array.from(new Set(state.plan?.missing || []));

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-0 md:p-4 bg-black/50 backdrop-blur-sm">
        <div className="relative w-full h-full md:h-auto md:max-h-[90vh] md:max-w-2xl bg-white dark:bg-neutral-900 md:rounded-2xl shadow-2xl flex flex-col overflow-hidden">
          <div className="flex items-start justify-between p-4 md:p-5 border-b border-slate-200 dark:border-neutral-800">
            <div className="min-w-0 flex-1 pr-2">
              <h2 className="text-base md:text-lg font-bold text-slate-800 dark:text-white truncate">
                {t('ASN 보내기')} — {row.shipment_no} → {row.partner?.client_name || row.client_name} ({transportText(row.partner?.transport || '', row.partner?.status || '', t)})
              </h2>
              <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1 text-xs text-slate-500 dark:text-neutral-400">
                <span>{t('송장')}: <b className="text-slate-700 dark:text-neutral-200">{row.tracking_number || '—'}</b></span>
                <span>{t('운송사')}: <b className="text-slate-700 dark:text-neutral-200">{row.carrier_label || '—'}</b></span>
                <span>{t('선적일')}: <b className="text-slate-700 dark:text-neutral-200">{shippedDateStr}</b></span>
              </div>
            </div>
            <button type="button" onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-neutral-200 rounded-lg">
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-4 md:p-5 space-y-4">
            {state.stale && (
              <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{t('그사이 출하 정보가 바뀌어 다시 확인했습니다')}</span>
              </div>
            )}
            {state.phase === 'LOADING' && (
              <div className="space-y-2 py-4">
                <div className="h-4 bg-slate-200 dark:bg-neutral-800 rounded animate-pulse w-3/4" />
                <div className="h-4 bg-slate-200 dark:bg-neutral-800 rounded animate-pulse w-1/2" />
                <p className="text-xs text-slate-500 dark:text-neutral-400 mt-2">{t('출하·대응표 확인 중')}</p>
              </div>
            )}
            {state.errorCode && state.phase === 'ERROR' && (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-lg text-xs text-rose-700 dark:text-rose-300 space-y-1">
                <p>{previewErrorText(state.errorCode, t)}</p>
                {state.errorCode === 'ASN_ALREADY_SENT' && (
                  <Link href={`/${routeLocale}/orders/edi`} className="underline font-semibold inline-block">{t('문서 보기')}</Link>
                )}
              </div>
            )}
            {state.phase === 'READY' && state.errorCode && (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-lg text-xs text-rose-700 dark:text-rose-300">
                {outboundMessageFor(state.errorCode)}
              </div>
            )}
            {state.phase === 'SEND_FAILED' && state.outcome && (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-lg text-xs text-rose-700 dark:text-rose-300">
                {state.outcome.errorCode
                  ? `${t('전송 실패')}: ${outboundMessageFor(state.outcome.errorCode)} — ${t('문서함에서 다시 보낼 수 있습니다')}`
                  : `${t('전송 실패')} — ${t('문서함에서 다시 보낼 수 있습니다')}`}
              </div>
            )}
            {state.plan && (
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-slate-600 dark:text-neutral-400">{t('출하 품목 내역')}</h3>
                <div className="hidden md:block border border-slate-200 dark:border-neutral-800 rounded-lg overflow-hidden">
                  <div className="overflow-x-auto"><table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-neutral-800 text-slate-600 dark:text-neutral-400 border-b border-slate-200 dark:border-neutral-800">
                      <tr>
                        <th className="p-2.5 w-10">#</th>
                        <th className="p-2.5">{t('품목')}</th>
                        <th className="p-2.5">{t('거래처 품번')}</th>
                        <th className="p-2.5 text-right">{t('수량')}</th>
                        <th className="p-2.5">{t('LOT')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-neutral-800">
                      {state.plan.lines.map((l) => (
                        <tr key={l.line_no} className="hover:bg-slate-50/50 dark:hover:bg-neutral-800/50">
                          <td className="p-2.5 text-slate-400">{l.line_no}</td>
                          <td className="p-2.5 font-medium">{row.item_names[l.item_id] || l.item_id}</td>
                          <td className="p-2.5">{l.partner_sku === '' ? <span className="text-rose-600 font-semibold">{t('연결 안 됨')}</span> : l.partner_sku}</td>
                          <td className="p-2.5 text-right font-mono">{l.qty}</td>
                          <td className="p-2.5 text-slate-500 font-mono text-[11px]">{lotText(l.lots)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table></div>
                </div>
                <div className="md:hidden space-y-2">
                  {state.plan.lines.map((l) => (
                    <div key={l.line_no} className="p-3 bg-slate-50 dark:bg-neutral-800 rounded-lg border border-slate-200 dark:border-neutral-700 text-xs space-y-1">
                      <div className="flex justify-between font-medium"><span>{row.item_names[l.item_id] || l.item_id}</span><span className="font-mono">{l.qty}</span></div>
                      <div className="flex justify-between text-slate-500">
                        <span>{t('거래처 품번')}: {l.partner_sku === '' ? <b className="text-rose-600">{t('연결 안 됨')}</b> : l.partner_sku}</span>
                        <span className="font-mono text-[11px]">{lotText(l.lots)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {uniqueMissing.length > 0 && (
              <div className="space-y-1.5 p-3 bg-rose-50/60 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/40 rounded-lg">
                <h4 className="text-xs font-bold text-rose-700 dark:text-rose-300">{t('막힌 이유')}</h4>
                <ul className="space-y-1">
                  {uniqueMissing.map((code) => {
                    const info = missingInfo(code, t);
                    return (
                      <li key={code} className="text-xs">
                        <span className="text-rose-600 dark:text-rose-400 font-medium">{info.message}</span>
                        {info.hint && <span className="text-slate-500 dark:text-neutral-400 ml-1.5 text-[11px]">({info.hint})</span>}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            {row.partner?.transport === 'PORTAL' && state.exported && (
              <div className="p-3 bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800 rounded-lg text-xs text-purple-700 dark:text-purple-300">
                {t('거래처 포털에 붙여 넣은 뒤 아래를 눌러 주세요')}
              </div>
            )}
          </div>
          <div className="p-4 border-t border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-900 flex flex-wrap items-center justify-end gap-2">
            {buttons.recheck.visible && (
              <button type="button" onClick={loadPreview} disabled={!buttons.recheck.enabled} className="min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 hover:bg-slate-100 text-slate-700 dark:text-neutral-300 flex items-center gap-1.5 disabled:opacity-50">
                <RefreshCw className="w-3.5 h-3.5" />{t('다시 확인')}
              </button>
            )}
            {buttons.send.visible && (
              <button type="button" onClick={sendNow} disabled={!buttons.send.enabled} className="min-h-[44px] px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50">
                {state.phase === 'WORKING' ? t('보내는 중…(최대 30초)') : t('생성 후 전송')}
              </button>
            )}
            {buttons.portal.visible && (
              <>
                <button type="button" onClick={() => exportPortal('xlsx')} disabled={!buttons.portal.enabled} className="min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50">{t('포털 양식 받기 엑셀')}</button>
                <button type="button" onClick={() => exportPortal('csv')} disabled={!buttons.portal.enabled} className="min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 hover:bg-slate-100 text-slate-700 dark:text-neutral-300 disabled:opacity-50">{t('포털 양식 받기 CSV')}</button>
              </>
            )}
            {buttons.done.visible && (
              <button type="button" onClick={portalDone} disabled={!buttons.done.enabled} className="min-h-[44px] px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50">{t('포털 입력 완료')}</button>
            )}
            <button type="button" onClick={onClose} className="min-h-[44px] px-4 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 hover:bg-slate-100 text-slate-700 dark:text-neutral-300">{t('닫기')}</button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
