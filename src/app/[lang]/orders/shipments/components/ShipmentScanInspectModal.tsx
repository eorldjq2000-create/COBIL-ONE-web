"use client";

import React, { useState, useCallback } from 'react';
import { X, Scan, Camera, CheckCircle2, AlertTriangle, Volume2 } from 'lucide-react';
import { toast } from 'sonner';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { useBarcodeScannerCamera } from '@/hooks/useBarcodeScannerCamera';
import { useUnifiedScan } from '@/hooks/scan/useUnifiedScan';
import { matchScan, applyInspect, lineKeyOf, parseLineQty, type ShipmentLike, type ShipmentLineLike } from './shipmentScan.logic';

interface ShipmentScanInspectModalProps {
  shipment: ShipmentLike;
  onClose: () => void;
}

export function ShipmentScanInspectModal({ shipment, onClose }: ShipmentScanInspectModalProps) {
  const { t } = useLanguage();
  const [scannedItems, setScannedItems] = useState<Record<string, number>>({});
  const [inputCode, setInputCode] = useState('');
  const [scanStatusMessage, setScanStatusMessage] = useState<{ text: string; type: 'success' | 'error' | 'idle' }>({
    text: t('바코드 또는 QR코드를 카메라에 비춰주세요.'),
    type: 'idle',
  });
  const [scannerKey] = useState(0);

  const playBeep = (isSuccess: boolean) => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = isSuccess ? 'sine' : 'sawtooth';
      osc.frequency.setValueAtTime(isSuccess ? 880 : 220, audioCtx.currentTime);
      gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + (isSuccess ? 0.15 : 0.4));
    } catch {
      // AudioContext failure tolerated
    }
  };

  const lines: ShipmentLineLike[] = Array.isArray(shipment.lines) && shipment.lines.length > 0
    ? shipment.lines : Array.isArray(shipment.items) ? shipment.items : [];
  const { scan } = useUnifiedScan();

  const handleScanCode = useCallback(async (code: string) => {
    if (!code || !code.trim()) return;
    const cleanCode = code.trim();
    const resolveResult = await scan(cleanCode);
    const match = matchScan(resolveResult || cleanCode, lines);

    setScannedItems((prev) => {
      const next = { ...prev };
      const status = applyInspect(next, lines, match);

      if (status === 'OK') {
        playBeep(true);
        const line = match.status === 'MATCH' ? match.line : undefined;
        const name = line?.item_name || cleanCode;
        const cur = next[line ? lineKeyOf(line) : ''] || 1;
        const target = line ? (parseLineQty(line.qty, line.quantity) ?? 1) : 1;
        setScanStatusMessage({ text: `[${name}] ${t('검수 확인')} (+1${t('개')}) ➔ (${cur}/${target}${t('개')})`, type: 'success' });
        toast.success(t('검수 확인'));
        return next;
      }

      playBeep(false);
      if (status === 'OVER') {
        const name = match.status === 'MATCH' ? match.line?.item_name : cleanCode;
        setScanStatusMessage({ text: `[${name || cleanCode}] ${t('이미 출하 수량을 모두 검수 완료했습니다!')}`, type: 'error' });
      } else if (status === 'AMBIGUOUS') {
        setScanStatusMessage({ text: t('동일 바코드의 품목이 여러 개 존재합니다. 수동 확인이 필요합니다.'), type: 'error' });
        toast.error(t('품목 식별 모호'));
      } else if (status === 'INVALID_QTY') {
        setScanStatusMessage({ text: t('유효하지 않은 수량입니다.'), type: 'error' });
      } else {
        setScanStatusMessage({ text: `${t('오출하 경고!')} [${cleanCode}] ${t('는 본 출하 건의 품목 목록에 없습니다.')}`, type: 'error' });
        toast.error(`${t('오출하 경고')}: ${cleanCode}`);
      }
      return prev;
    });
  }, [lines, scan, t]);

  useBarcodeScannerCamera(false, scannerKey, handleScanCode);
  const shipmentNo = String(shipment.shipment_no || shipment.id || '');
  const clientName = String(shipment.client_name || t('거래처'));

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
        <div className="bg-white dark:bg-slate-900 rounded-[32px] border border-neutral-200 dark:border-slate-800 p-6 max-w-2xl w-full shadow-2xl relative">
          <div className="flex justify-between items-center mb-4 pb-3 border-b border-neutral-100 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-blue-100 dark:bg-blue-950/60 rounded-xl text-blue-600"><Scan className="w-5 h-5" /></div>
              <div>
                <h3 className="font-extrabold text-base">{t('바코드·QR 실시간 출하 검수기')}</h3>
                <p className="text-xs text-neutral-500 font-mono">{t('송장')}: {shipmentNo} ({clientName})</p>
              </div>
            </div>
            <button onClick={onClose} className="p-2 text-neutral-400 hover:text-black dark:hover:text-white rounded-xl"><X className="w-5 h-5" /></button>
          </div>

          <div className="relative w-full h-52 bg-black rounded-2xl overflow-hidden mb-4 border border-neutral-200 dark:border-neutral-700 flex items-center justify-center">
            <div id="reader" className="w-full h-full object-cover [&>video]:w-full [&>video]:h-full [&>video]:object-cover" />
            <div className="absolute inset-0 border-2 border-dashed border-blue-500/60 rounded-2xl pointer-events-none flex items-center justify-center">
              <div className="w-48 h-28 border-2 border-emerald-400 rounded-lg animate-pulse" />
            </div>
            <div className="absolute bottom-2 left-2 right-2 bg-black/60 backdrop-blur-sm text-white text-[11px] px-3 py-1.5 rounded-lg flex justify-between items-center pointer-events-none">
              <span className="flex items-center gap-1"><Camera className="w-3.5 h-3.5 text-blue-400" /> {t('카메라 스캐너 작동중')}</span>
              <span className="text-emerald-400 font-mono">Audio Beep ON</span>
            </div>
          </div>

          <div className="mb-4">
            <label className="block text-xs font-bold text-neutral-500 mb-1">{t('바코드 스캐너 리더기 입력 / 시뮬레이터 테스트')}</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={inputCode}
                onChange={(e) => setInputCode(e.target.value)}
                placeholder={t('바코드 번호 또는 품목명 입력 후 Enter...')}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229 && inputCode) { handleScanCode(inputCode); setInputCode(''); } }}
                className="flex-1 px-4 py-2 rounded-xl border border-neutral-200 dark:border-slate-800 bg-neutral-50 dark:bg-slate-800 text-xs font-mono"
              />
              <button
                type="button"
                onClick={() => { const f = lines[0]; if (f) handleScanCode(String(f.sku_code || f.item_key || f.item_id || f.item_name || '')); }}
                className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold"
              >{t('자동인식 테스트')}</button>
            </div>
          </div>

          <div className={`p-3 rounded-xl text-xs font-bold mb-4 flex items-center gap-2 ${
            scanStatusMessage.type === 'success' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300' :
            scanStatusMessage.type === 'error' ? 'bg-red-100 text-red-800 dark:bg-red-950/50 dark:text-red-300' :
            'bg-neutral-100 text-neutral-600 dark:bg-slate-800 dark:text-neutral-300'
          }`}>
            {scanStatusMessage.type === 'success' ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" /> :
             scanStatusMessage.type === 'error' ? <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" /> :
             <Volume2 className="w-4 h-4 text-blue-600 shrink-0" />}
            <span>{scanStatusMessage.text}</span>
          </div>

          <div className="border border-neutral-200 dark:border-slate-800 rounded-2xl overflow-hidden mb-6 max-h-44 overflow-y-auto">
            <div className="overflow-x-auto"><table className="w-full text-xs text-left">
              <thead className="bg-neutral-50 dark:bg-slate-800/60 font-bold border-b border-neutral-200 dark:border-slate-800 sticky top-0">
                <tr>
                  <th className="p-2.5">{t('품목명')}</th>
                  <th className="p-2.5 text-center">{t('출하 수량')}</th>
                  <th className="p-2.5 text-center">{t('스캔 검수 수량')}</th>
                  <th className="p-2.5 text-center">{t('검수 상태')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-slate-800">
                {lines.map((it, idx) => {
                  const targetQty = parseLineQty(it.qty, it.quantity) ?? 0;
                  const scannedQty = scannedItems[lineKeyOf(it)] || 0;
                  const isDone = targetQty > 0 && scannedQty >= targetQty;
                  return (
                    <tr key={idx} className={isDone ? 'bg-emerald-50/40 dark:bg-emerald-950/20' : ''}>
                      <td className="p-2.5 font-semibold">{String(it.item_name || it.item_key || '-')} <span className="text-neutral-400 font-mono text-[10px]">({String(it.sku_code || it.item_id || it.spec || '')})</span></td>
                      <td className="p-2.5 text-center font-mono font-bold">{targetQty}{t('개')}</td>
                      <td className="p-2.5 text-center font-mono font-bold text-blue-600">{scannedQty}{t('개')}</td>
                      <td className="p-2.5 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          isDone ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' :
                          scannedQty > 0 ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300' :
                          'bg-neutral-100 text-neutral-500 dark:bg-slate-800 dark:text-neutral-400'
                        }`}>{isDone ? t('검수 완료 ✓') : scannedQty > 0 ? t('검수 중') : t('미검수')}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table></div>
          </div>

          <div className="flex justify-end gap-2">
            <button onClick={onClose} className="px-5 py-2.5 rounded-xl border border-neutral-200 dark:border-slate-800 font-bold text-xs">{t('닫기')}</button>
            <button onClick={() => { toast.success(t('출하 검수 승인이 완료되었습니다!')); onClose(); }} className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md">{t('검수 완료 및 패킹 확정')}</button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
