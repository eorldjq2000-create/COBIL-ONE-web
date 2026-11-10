import React, { useState, useEffect, useRef } from 'react';
import { X, Printer, RefreshCw, Trash2, Plus, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import { v2Fetch } from '@/lib/v2/client';
import ModalPortal from '@/components/common/ModalPortal';
import { printWaybills } from '@/lib/print/printWaybill';
import type { WaybillRecord } from '@/lib/logistics/waybill/waybill';
import { runTrackingRefresh } from './parcel/runTrackingRefresh';
import { IssueTab } from './parcel/IssueTab';
import {
  CARRIER_OPTIONS,
  validateWaybillForm,
  buildWaybillPayload,
  waybillErrorMessage,
  getDisplayWaybills,
  getCarrierName,
  type WaybillFormErrors,
} from './waybillForm.logic';

interface WaybillModalProps {
  isOpen: boolean;
  onClose: () => void;
  shipment: any;
  onSuccess?: () => void;
}

export function WaybillModal({ isOpen, onClose, shipment, onSuccess }: WaybillModalProps) {
  const { t } = useLanguage();
  const [waybills, setWaybills] = useState<WaybillRecord[]>(() => getDisplayWaybills(shipment));
  const [carrier, setCarrier] = useState('CJ'); const [trackingNumber, setTrackingNumber] = useState('');
  const [boxes, setBoxes] = useState<string | number>(1); const [errors, setErrors] = useState<WaybillFormErrors>({});
  const [submitting, setSubmitting] = useState(false); const [deletingNo, setDeletingNo] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false); const [tab, setTab] = useState<'issue' | 'manual'>('issue');
  const addIdemRef = useRef<{ sig: string; key: string } | null>(null);
  const deleteIdemRef = useRef<{ sig: string; key: string } | null>(null);
  const refreshIdemRef = useRef<{ sig: string; key: string } | null>(null);

  useEffect(() => { setWaybills(getDisplayWaybills(shipment)); }, [shipment]);
  if (!isOpen) return null;

  const handleAdd = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (submitting) return;
    const v = validateWaybillForm({ carrier, tracking_number: trackingNumber, boxes }, waybills);
    if (!v.valid) { setErrors(v.errors); return; }
    setErrors({});
    setSubmitting(true);
    const payload = buildWaybillPayload({ carrier, tracking_number: trackingNumber, boxes });
    const path = `/api/v2/shipments/${shipment.id}/waybill`;
    const sig = JSON.stringify(['POST', path, payload]);
    if (!addIdemRef.current || addIdemRef.current.sig !== sig) addIdemRef.current = { sig, key: crypto.randomUUID() };
    const idempotencyKey = addIdemRef.current.key;
    try {
      const data = await v2Fetch<{ waybills?: WaybillRecord[] }>(path, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey }, body: JSON.stringify(payload),
      });
      addIdemRef.current = null;
      toast.success(t('운송장이 등록되었습니다.'));
      setWaybills(data?.waybills || []); setTrackingNumber(''); setBoxes(1); onSuccess?.();
    } catch (err: any) {
      toast.error(waybillErrorMessage(err?.code, err?.message || err?.error));
    } finally { setSubmitting(false); }
  };

  const handleDelete = async (num: string) => {
    if (submitting || deletingNo) return;
    setDeletingNo(num);
    const path = `/api/v2/shipments/${shipment.id}/waybill?tracking_number=${encodeURIComponent(num)}`;
    const sig = JSON.stringify(['DELETE', path, null]);
    if (!deleteIdemRef.current || deleteIdemRef.current.sig !== sig) deleteIdemRef.current = { sig, key: crypto.randomUUID() };
    const idempotencyKey = deleteIdemRef.current.key;
    try {
      const data = await v2Fetch<{ waybills?: WaybillRecord[] }>(path, {
        method: 'DELETE', headers: { 'Idempotency-Key': idempotencyKey },
      });
      deleteIdemRef.current = null;
      toast.success(t('운송장이 삭제되었습니다.'));
      setWaybills(data?.waybills || []); onSuccess?.();
    } catch (err: any) {
      toast.error(waybillErrorMessage(err?.code, err?.message || err?.error));
    } finally { setDeletingNo(null); }
  };

  const handlePrint = async () => {
    if (!waybills || waybills.length === 0) { toast.error(t('출력할 운송장이 없습니다.')); return; }
    await printWaybills(shipment, waybills as any);
  };

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    const sig = JSON.stringify(['POST', `/api/v2/shipments/${shipment.id}/tracking-refresh`, null]);
    if (!refreshIdemRef.current || refreshIdemRef.current.sig !== sig) refreshIdemRef.current = { sig, key: crypto.randomUUID() };
    try {
      const r = await runTrackingRefresh({
        shipmentId: shipment.id, waybills, t, idempotencyKey: refreshIdemRef.current.key,
      });
      if (r.status === 'DONE' || r.status === 'MANUAL') refreshIdemRef.current = null;
      if (r.waybills) { setWaybills(r.waybills as WaybillRecord[]); onSuccess?.(); }
    } finally { setRefreshing(false); }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-neutral-200 dark:border-slate-800 p-6 max-w-xl w-full shadow-2xl relative text-xs">
          <div className="flex justify-between items-center mb-4 pb-3 border-b border-neutral-100 dark:border-slate-800">
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">{t('운송장 관리')}</h3>
              <p className="text-[11px] text-slate-400 font-mono mt-0.5">{shipment.shipment_no || shipment.id} · {shipment.client_name || '-'}</p>
            </div>
            <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-black dark:hover:text-white rounded-lg"><X className="w-5 h-5" /></button>
          </div>

          <div role="tablist" className="flex gap-1 mb-3"><button type="button" onClick={() => setTab('issue')} className={`px-3 py-1.5 rounded-xl font-bold text-xs transition-all ${tab === 'issue' ? 'bg-indigo-600 text-white shadow-sm' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>{t('발행')}</button><button type="button" onClick={() => setTab('manual')} className={`px-3 py-1.5 rounded-xl font-bold text-xs transition-all ${tab === 'manual' ? 'bg-indigo-600 text-white shadow-sm' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>{t('직접 입력')}</button></div>
          {tab === 'issue' && <IssueTab shipment={shipment} onNoContract={() => setTab('manual')} onWaybills={(w) => setWaybills(w as WaybillRecord[])} />}
          {tab === 'manual' && (<>
          <form onSubmit={handleAdd} className="space-y-3 bg-slate-50 dark:bg-slate-800/50 p-3.5 rounded-2xl border border-neutral-200 dark:border-slate-700/60 mb-4">
            <div className="grid grid-cols-12 gap-2">
              <div className="col-span-4">
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">{t('택배사')}</label>
                <select value={carrier} onChange={(e) => setCarrier(e.target.value)} className="w-full h-8 px-2 rounded-lg border border-neutral-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs">
                  {CARRIER_OPTIONS.map((c) => (<option key={c.code} value={c.code}>{c.name}</option>))}
                </select>
                {errors.carrier && <p className="text-[10px] text-rose-500 mt-0.5">{t('택배사를 선택해주세요.')}</p>}
              </div>
              <div className="col-span-6">
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">{t('운송장 번호')}</label>
                <input type="text" value={trackingNumber} onChange={(e) => setTrackingNumber(e.target.value)} placeholder={t('운송장 번호 입력 (바코드 스캔 지원)')} className="w-full h-8 px-2.5 rounded-lg border border-neutral-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs" />
                {errors.tracking_number && (
                  <p className="text-[10px] text-rose-500 mt-0.5">
                    {errors.tracking_number === '이미 등록된 운송장 번호입니다.' ? t('이미 등록된 운송장 번호입니다.') : errors.tracking_number === '운송장 번호를 입력해주세요.' ? t('운송장 번호를 입력해주세요.') : t('유효한 운송장 번호를 입력해주세요 (영숫자 8~20자).')}
                  </p>
                )}
              </div>
              <div className="col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">{t('박스 수')}</label>
                <input type="number" min="1" max="99" value={boxes} onChange={(e) => setBoxes(e.target.value)} className="w-full h-8 px-2 rounded-lg border border-neutral-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-center font-mono text-xs" />
                {errors.boxes && <p className="text-[10px] text-rose-500 mt-0.5">{t('박스 수는 1에서 99 사이의 정수여야 합니다.')}</p>}
              </div>
            </div>
            <div className="flex justify-end">
              <button type="submit" disabled={submitting} className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white font-bold hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-1 shadow-sm transition-all">
                {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                {submitting ? t('등록 중...') : t('운송장 추가')}
              </button>
            </div>
          </form>

          <div className="mb-4">
            <div className="flex justify-between items-center mb-2">
              <span className="font-semibold text-slate-700 dark:text-slate-200">{t('운송장 목록')} ({waybills.length})</span>
              <div className="flex items-center gap-1.5">
                <button type="button" onClick={handlePrint} className="px-2.5 py-1 rounded-lg border border-neutral-300 dark:border-slate-700 hover:bg-neutral-100 dark:hover:bg-slate-800 font-semibold flex items-center gap-1 text-[11px] transition-all">
                  <Printer className="w-3 h-3" />{t('운송장 출력')}
                </button>
                <button type="button" onClick={handleRefresh} disabled={refreshing} className="px-2.5 py-1 rounded-lg border border-neutral-300 dark:border-slate-700 hover:bg-neutral-100 dark:hover:bg-slate-800 font-semibold flex items-center gap-1 text-[11px] disabled:opacity-50 transition-all">
                  <RefreshCw className={`w-3 h-3 ${refreshing ? 'animate-spin' : ''}`} />{refreshing ? t('갱신 중...') : t('추적 새로고침')}
                </button>
              </div>
            </div>
            <div className="max-h-48 overflow-y-auto border border-neutral-200 dark:border-slate-800 rounded-xl divide-y divide-neutral-100 dark:divide-slate-800">
              {waybills.length === 0 ? (
                <div className="p-4 text-center text-slate-400 text-[11px]">{t('등록된 운송장이 없습니다.')}</div>
              ) : (
                waybills.map((w) => (
                  <div key={w.tracking_number} className="p-2.5 flex items-center justify-between hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                    <div className="flex items-center gap-2">
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300">{getCarrierName(w.carrier_code)}</span>
                      <span className="font-mono font-semibold text-slate-900 dark:text-white">{w.tracking_number}</span>
                      <span className="text-[10px] text-slate-400">{w.boxes || 1}{t('박스')}</span>
                    </div>
                    {!((w as any).issued_via) && (<button type="button" disabled={deletingNo === w.tracking_number} onClick={() => handleDelete(w.tracking_number)} className="p-1 text-slate-400 hover:text-rose-600 rounded disabled:opacity-50 transition-all" title={deletingNo === w.tracking_number ? t('삭제 중...') : t('삭제')}>
                      {deletingNo === w.tracking_number ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                    </button>)}
                  </div>
                ))
              )}
            </div>
          </div>
          </>)}

          <div className="flex justify-end pt-2 border-t border-neutral-100 dark:border-slate-800">
            <button type="button" onClick={onClose} className="px-4 py-1.5 rounded-xl border border-neutral-300 dark:border-slate-700 hover:bg-neutral-100 dark:hover:bg-slate-800 font-bold text-slate-700 dark:text-slate-200 transition-all">{t('닫기')}</button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
