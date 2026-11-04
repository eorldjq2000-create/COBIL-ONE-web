import React, { useState, useEffect, useRef } from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { docTypeLabel, statusLabel } from './tradeDocList.logic';
import { DocView, validateOverrideReason, detailErrorText } from './tradeDocDetail.logic';

export interface TradeDocHeaderProps {
  t: (k: string) => string; doc: DocView;
  counts: { uncertain: number; failed: number; ok: number; unreviewed: number };
  actions: { edit: boolean; confirm: boolean; remove: boolean; voidIt: boolean; lcPanel: boolean; tracking: boolean };
  busy: boolean; blockerTexts: string[];
  onConfirm: () => void; onRemove: () => void; onVoid: (reason: string) => void; onTracking: () => void;
  trackingState: {
    status: 'idle' | 'loading' | 'ready' | 'error';
    data?: { blNumber: string; cargMtNo: string; prcsStts: string; vessel: string | null; carrier: string | null };
    errorCode?: string; errorMessage?: string;
  };
  onBack: () => void;
}

export default function TradeDocHeader(props: TradeDocHeaderProps) {
  const {
    t, doc, counts, actions: act, busy, blockerTexts,
    onConfirm, onRemove, onVoid, onTracking, trackingState, onBack,
  } = props;

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [voidOpen, setVoidOpen] = useState(false);
  const [voidReason, setVoidReason] = useState('');
  const deleteBtnRef = useRef<HTMLButtonElement>(null);
  const voidInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (deleteOpen) deleteBtnRef.current?.focus();
    if (voidOpen) voidInputRef.current?.focus();
  }, [deleteOpen, voidOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) { setDeleteOpen(false); setVoidOpen(false); }
    };
    if (deleteOpen || voidOpen) {
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }
  }, [deleteOpen, voidOpen, busy]);

  const rawKey = doc.doc_type === 'BL' ? doc.fields.bl_number?.value :
    doc.doc_type === 'INVOICE' ? doc.fields.invoice_number?.value :
    doc.doc_type === 'PACKING' ? doc.fields.packing_number?.value : null;
  const keyVal = rawKey ? String(rawKey) : '—';

  return (
    <div className="mb-6 p-4 bg-white dark:bg-neutral-950 border border-neutral-200 rounded-xl shadow-sm">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <button type="button" onClick={onBack} className="text-xs text-neutral-500 hover:text-neutral-800 flex items-center gap-1 mb-2 min-h-[44px]">
            ← {t('목록으로')}
          </button>
          <div className="flex items-center gap-3 flex-wrap">
            <span className="px-2.5 py-0.5 rounded text-xs font-bold bg-neutral-900 text-white">{docTypeLabel(doc.doc_type, t)}</span>
            <h1 className="text-xl font-bold text-neutral-900 font-mono">{keyVal}</h1>
            <span className="px-2.5 py-0.5 rounded text-xs font-semibold bg-neutral-100 text-neutral-700">{statusLabel(doc.status, t)}</span>
          </div>
          <div className="text-xs text-neutral-500 mt-2">
            {t('확인 필요 {u} · 검증 실패 {f} · 정상 {ok} (아직 안 본 칸 {un})')
              .replace('{u}', String(counts.uncertain)).replace('{f}', String(counts.failed))
              .replace('{ok}', String(counts.ok)).replace('{un}', String(counts.unreviewed))}
          </div>
        </div>

        <div className="flex flex-col items-end gap-2">
          {blockerTexts.length > 0 && (
            <div className="p-2 bg-amber-50 border border-amber-200 rounded text-xs text-amber-800 space-y-1 text-right">
              {blockerTexts.map((txt, i) => <div key={i}>{txt}</div>)}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {act.remove && (
              <button
                type="button" disabled={busy} onClick={() => setDeleteOpen(true)}
                className={`px-3 py-1.5 border border-red-300 text-red-600 hover:bg-red-50 rounded text-xs font-semibold min-h-[44px] ${busy ? 'opacity-50' : ''}`}
              >
                {t('삭제')}
              </button>
            )}
            {act.voidIt && (
              <button
                type="button" disabled={busy} onClick={() => { setVoidReason(''); setVoidOpen(true); }}
                className={`px-3 py-1.5 border border-red-500 text-red-700 hover:bg-red-50 rounded text-xs font-semibold min-h-[44px] ${busy ? 'opacity-50' : ''}`}
              >
                {t('서류 취소')}
              </button>
            )}
            {act.tracking && (
              <button
                type="button" disabled={busy || trackingState.status === 'loading'} onClick={onTracking}
                className={`px-3 py-1.5 border border-sky-500 text-sky-700 hover:bg-sky-50 rounded text-xs font-semibold min-h-[44px] ${busy ? 'opacity-50' : ''}`}
              >
                {t('화물 진행 조회')}
              </button>
            )}
            {act.confirm && (
              <button
                type="button" disabled={busy} onClick={onConfirm}
                className={`px-4 py-1.5 bg-primary-600 hover:bg-primary-700 text-white rounded text-xs font-bold min-h-[44px] ${busy ? 'opacity-50' : ''}`}
              >
                {t('확정')}
              </button>
            )}
          </div>
        </div>
      </div>

      {act.tracking && trackingState.status !== 'idle' && (
        <div className="mt-4 p-3 bg-neutral-50 rounded-lg border border-neutral-200 text-xs">
          {trackingState.status === 'loading' && <p>{t('화물 진행 상태를 조회하는 중...')}</p>}
          {trackingState.status === 'error' && (
            <p className="text-red-600">{detailErrorText(trackingState.errorCode, t)}{trackingState.errorMessage ? ` (${trackingState.errorMessage})` : ''}</p>
          )}
          {trackingState.status === 'ready' && trackingState.data && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div><span className="text-neutral-500">{t('선박')}:</span> <span className="font-semibold">{trackingState.data.vessel ?? '—'}</span></div>
              <div><span className="text-neutral-500">{t('운송사')}:</span> <span className="font-semibold">{trackingState.data.carrier ?? '—'}</span></div>
              <div><span className="text-neutral-500">{t('처리 상태')}:</span> <span className="font-semibold">{trackingState.data.prcsStts}</span></div>
              <div><span className="text-neutral-500">{t('화물관리번호')}:</span> <span className="font-mono">{trackingState.data.cargMtNo}</span></div>
            </div>
          )}
        </div>
      )}

      {deleteOpen && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40">
            <div className="bg-white dark:bg-neutral-950 rounded-xl max-w-sm w-full p-5 space-y-4">
              <h3 className="font-bold text-neutral-900 text-sm">{t('서류 삭제')}</h3>
              <p className="text-xs text-neutral-600">{t('이 서류를 삭제할까요? 이미 낸 읽기 요금은 돌려드리지 않습니다.')}</p>
              <div className="flex justify-end gap-2">
                <button type="button" disabled={busy} onClick={() => setDeleteOpen(false)} className="px-3 py-1.5 border rounded text-xs min-h-[44px]">
                  {t('취소')}
                </button>
                <button
                  ref={deleteBtnRef} type="button" disabled={busy} onClick={() => { setDeleteOpen(false); onRemove(); }}
                  className="px-3 py-1.5 bg-red-600 text-white rounded text-xs font-semibold min-h-[44px]"
                >
                  {t('삭제')}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {voidOpen && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40">
            <div className="bg-white dark:bg-neutral-950 rounded-xl max-w-sm w-full p-5 space-y-4">
              <h3 className="font-bold text-neutral-900 text-sm">{t('서류 취소')}</h3>
              <input
                ref={voidInputRef} type="text" placeholder={t('취소 사유 입력 (1~200자)')} value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)} className="w-full text-xs p-2 border rounded min-h-[44px]"
              />
              <div className="flex justify-end gap-2">
                <button type="button" disabled={busy} onClick={() => setVoidOpen(false)} className="px-3 py-1.5 border rounded text-xs min-h-[44px]">
                  {t('취소')}
                </button>
                <button
                  type="button" disabled={busy || !validateOverrideReason(voidReason).ok}
                  onClick={() => { setVoidOpen(false); onVoid(voidReason); }}
                  className={`px-3 py-1.5 bg-red-600 text-white rounded text-xs font-semibold min-h-[44px] ${busy || !validateOverrideReason(voidReason).ok ? 'opacity-50' : ''}`}
                >
                  {t('취소 처리')}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
