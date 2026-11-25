"use client";

import React, { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { X, Camera, PackagePlus } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';
import { useAuth } from '@/contexts/AuthContext';
import { useStockInOutTransaction } from '@/hooks/useStockInOutTransaction';
import { useUnifiedScan } from '@/hooks/scan/useUnifiedScan';
import type { ScanResolveItem } from '@/lib/barcode/resolveScan';
import { toast } from 'sonner';
import { db } from '@/lib/firebase';
import { isLocalInstallMode } from '@/lib/local/localMode';
import { collection, query, where } from 'firebase/firestore';
import { getScopedDocs } from '@/lib/branch/clientScope';

const MobileBarcodeScanner = dynamic(() => import('../MobileBarcodeScanner'), { ssr: false });

interface QuickModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface WarehouseOption {
  id: string;
  list_name: string;
}

export function MobileStockInOutModal({ isOpen, onClose }: QuickModalProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const { submitting, executeStockTransaction } = useStockInOutTransaction();
  const { scan: unifiedScan } = useUnifiedScan();
  const [materialCode, setMaterialCode] = useState('');
  const [qty, setQty] = useState('1');
  const [type, setType] = useState<'IN' | 'OUT'>('IN');
  const [listId, setListId] = useState('');
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([]);
  const [loadingWarehouses, setLoadingWarehouses] = useState(false);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [ambiguousItems, setAmbiguousItems] = useState<ScanResolveItem[] | null>(null);

  useEffect(() => {
    const cc = appUser?.company_code;
    if (isLocalInstallMode() || !db || !isOpen || !cc) return;
    let isMounted = true;
    setLoadingWarehouses(true);
    const q = query(collection(db, "Companies", cc, "Inventory_Lists"), where("is_deleted", "==", false));
    getScopedDocs(q).then((snap) => {
      if (!isMounted) return;
      const list: WarehouseOption[] = snap.docs.map(d => ({ id: d.id, list_name: d.data().list_name || d.id }));
      setWarehouses(list);
      if (list.length > 0 && !listId) setListId(list[0].id);
    }).catch(err => console.error("Failed to load warehouses:", err))
      .finally(() => { if (isMounted) setLoadingWarehouses(false); });
    return () => { isMounted = false; };
  }, [isOpen, appUser?.company_code, listId]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!listId) return toast.error(t('창고를 선택해주세요.'));
    if (!materialCode || !appUser?.company_code) return;
    try {
      await executeStockTransaction(appUser.company_code, appUser.user_name || "사용자", materialCode, Number(qty), type, listId);
      toast.success(type === 'IN' ? t('자재 입고 및 Audit Log가 기록되었습니다.') : t('자재 출고 및 Audit Log가 기록되었습니다.'));
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('처리 중 오류가 발생했습니다.');
      toast.error(msg);
    }
  };

  const handleScanSuccess = async (scannedCode: string) => {
    setIsScannerOpen(false);
    if (!scannedCode) return;
    const res = await unifiedScan(scannedCode);
    if (!res || res.status === 'NOT_FOUND' || res.status === 'INVALID') {
      toast.error(t('등록되지 않은 바코드입니다.'));
      setAmbiguousItems(null);
      return;
    }
    if (res.status === 'FOUND' && res.items.length > 0) {
      const item = res.items[0];
      setMaterialCode(item.sku_code);
      if (item.listId) setListId(item.listId);
      setAmbiguousItems(null);
      return;
    }
    if (res.status === 'AMBIGUOUS' && res.items.length > 0) {
      setAmbiguousItems(res.items);
      return;
    }
    toast.error(t('등록되지 않은 바코드입니다.'));
    setAmbiguousItems(null);
  };

  return (
    <>
      <ModalPortal>
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#121318] text-white rounded-3xl border border-white/10 p-6 space-y-4 shadow-2xl">
            <div className="flex justify-between items-center border-b border-white/10 pb-3">
              <h3 className="font-bold text-sm flex items-center gap-2">
                <PackagePlus className="w-4 h-4 text-blue-400" />
                {t('현장 자재 입출고 & 음수 차단')}
              </h3>
              <button onClick={onClose} aria-label={t('닫기')} className="p-1 text-neutral-400 hover:text-white"><X className="w-5 h-5" /></button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3 text-xs">
              <div className="flex gap-2 p-1 bg-white dark:bg-neutral-950/5 rounded-xl border border-white/10">
                <button type="button" onClick={() => setType('IN')} className={`flex-1 py-2 font-bold rounded-lg transition-all ${type === 'IN' ? 'bg-blue-600 text-white shadow-md' : 'text-neutral-400'}`}>{t('입고 (+)')}</button>
                <button type="button" onClick={() => setType('OUT')} className={`flex-1 py-2 font-bold rounded-lg transition-all ${type === 'OUT' ? 'bg-red-600 text-white shadow-md' : 'text-neutral-400'}`}>{t('출고 (-)')}</button>
              </div>

              <div>
                <label htmlFor="mobilestockinoutmodal-wh" className="text-neutral-400 block mb-1 font-bold">{t('담당 창고')}</label>
                <select id="mobilestockinoutmodal-wh" value={listId} onChange={e => setListId(e.target.value)} className="w-full p-3 bg-neutral-900 border border-white/10 rounded-xl text-white outline-none focus:border-blue-500 font-bold" required disabled={loadingWarehouses}>
                  <option value="" disabled>{loadingWarehouses ? t('창고 목록 로딩 중...') : t('창고를 선택하세요')}</option>
                  {warehouses.map(wh => (<option key={wh.id} value={wh.id}>{wh.list_name}</option>))}
                </select>
              </div>

              {ambiguousItems && ambiguousItems.length > 0 && (
                <div className="p-2.5 bg-neutral-900 border border-amber-500/30 rounded-xl space-y-1.5">
                  <div className="flex justify-between items-center text-xs font-bold text-amber-400">
                    <span>{t('여러 품목이 발견되었습니다. 선택해주세요:')}</span>
                    <button type="button" onClick={() => setAmbiguousItems(null)} className="text-neutral-400 hover:text-white">✕</button>
                  </div>
                  <div className="max-h-32 overflow-y-auto space-y-1">
                    {ambiguousItems.map((item) => (
                      <button key={`${item.listId}_${item.id}`} type="button" onClick={() => { setMaterialCode(item.sku_code); if (item.listId) setListId(item.listId); setAmbiguousItems(null); }} className="w-full text-left p-1.5 rounded-lg bg-white dark:bg-neutral-950/5 hover:bg-blue-600/30 border border-white/10 flex justify-between items-center text-xs">
                        <div>
                          <div className="font-bold text-white">{item.item_name}</div>
                          <div className="text-[10px] text-neutral-400 font-mono">{item.sku_code} · {item.listName}</div>
                        </div>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-300 font-bold">{t('선택')}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="mobilestockinoutmodal-mat" className="text-neutral-400 block mb-1 font-bold">{t('자재 코드 / 바코드')}</label>
                <div className="flex gap-2">
                  <input id="mobilestockinoutmodal-mat" type="text" value={materialCode} onChange={e => setMaterialCode(e.target.value)} placeholder="MAT-001" className="flex-1 p-3 bg-neutral-900 border border-white/10 rounded-xl text-white outline-none focus:border-blue-500 font-mono" required />
                  <button type="button" onClick={() => setIsScannerOpen(true)} className="px-3 bg-blue-600 hover:bg-blue-500 text-white rounded-xl flex items-center gap-1 font-bold shadow-md"><Camera className="w-4 h-4" /></button>
                </div>
              </div>

              <div>
                <label htmlFor="mobilestockinoutmodal-qty" className="text-neutral-400 block mb-1 font-bold">{t('수량')}</label>
                <input id="mobilestockinoutmodal-qty" type="number" value={qty} onChange={e => setQty(e.target.value)} placeholder="1" className="w-full p-3 bg-neutral-900 border border-white/10 rounded-xl text-white outline-none focus:border-blue-500 font-bold" required />
              </div>

              <button type="submit" disabled={submitting} className="w-full py-3.5 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl shadow-lg transition-colors mt-2">
                {submitting ? t('원자적 트랜잭션 처리 중...') : t('입출고 트랜잭션 실행')}
              </button>
            </form>
          </div>
        </div>
      </ModalPortal>

      {isScannerOpen && (
        <MobileBarcodeScanner isOpen={isScannerOpen} onScanSuccess={handleScanSuccess} onClose={() => setIsScannerOpen(false)} />
      )}
    </>
  );
}
