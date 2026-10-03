import React, { useState } from 'react';
import { X, CheckCircle2, Loader2 } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { useSubmitSalesReturn, SubmitSalesReturnResponse } from '@/hooks/sales/useSalesReturns';
import { hasPermission } from '@/utils/permissions/clientPermissions';
import { toast } from 'sonner';
import ModalPortal from '@/components/common/ModalPortal';
import { Shipment } from './types';

interface SalesReturnModalProps {
  shipment: Shipment; onClose: () => void; onSuccess?: () => void;
}

export function SalesReturnModal({ shipment, onClose, onSuccess }: SalesReturnModalProps) {
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const [idempotencyKey] = useState(() => `SR-KEY-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`);
  const canManageWh = hasPermission(appUser, 'canManageWarehouse');

  const [returnItems, setReturnItems] = useState(() => (shipment.items || []).map((it: any) => ({
    item_id: String(it.item_id), item_name: it.item_name || it.item_id,
    qty: Number(it.qty || 0), returned_qty: Number(it.returned_qty || 0),
    unit_price: Number(it.unit_price || 0), return_qty: 0, hasInv: Boolean(it.inventory_item_id),
  })));
  const [reasonCode, setReasonCode] = useState('DAMAGED');
  const [memo, setMemo] = useState('');
  const [restockOverridden, setRestockOverridden] = useState(false);
  const [restock, setRestock] = useState(false);
  const [result, setResult] = useState<SubmitSalesReturnResponse | null>(null);
  const submitMutation = useSubmitSalesReturn();

  const handleReasonChange = (code: string) => {
    setReasonCode(code);
    if (!restockOverridden && canManageWh) setRestock(code !== 'DAMAGED' && code !== 'DEFECT');
  };

  const isRestockDisabled = !canManageWh || returnItems.some((it) => it.return_qty > 0 && !it.hasInv);
  const totalReturnQty = returnItems.reduce((acc, it) => acc + it.return_qty, 0);
  const previewSupply = returnItems.reduce((acc, it) => acc + it.return_qty * it.unit_price, 0);
  const previewTotal = previewSupply + Math.floor(previewSupply * 0.1);

  const handleQtyChange = (itemId: string, val: string) => {
    const num = parseInt(val, 10);
    setReturnItems((prev) => prev.map((it) => it.item_id !== itemId ? it : {
      ...it, return_qty: isNaN(num) || num < 0 ? 0 : Math.min(num, Math.max(0, it.qty - it.returned_qty)),
    }));
  };

  const handleSubmit = async () => {
    if (totalReturnQty <= 0) return;
    if (reasonCode === 'OTHER' && !memo.trim()) return toast.error(t('사유가 기타인 경우 메모를 입력해야 합니다.'));
    const items = returnItems.filter((it) => it.return_qty > 0).map((it) => ({ item_id: it.item_id, qty: it.return_qty }));
    try {
      const res = await submitMutation.mutateAsync({
        idempotencyKey,
        payload: {
          shipmentId: shipment.id, reason_code: reasonCode, memo: memo.trim(),
          restock: isRestockDisabled ? false : restock, items,
        },
      });
      setResult(res);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || err?.message || t('반품 처리에 실패했습니다.'));
    }
  };

  const reasons = [
    { code: 'DAMAGED', label: t('파손') }, { code: 'WRONG_ITEM', label: t('오배송') },
    { code: 'CHANGE_OF_MIND', label: t('고객 변심') }, { code: 'DEFECT', label: t('품질 불량') },
    { code: 'OTHER', label: t('기타') },
  ];

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-neutral-200 dark:border-slate-800 p-6 max-w-xl w-full shadow-2xl relative text-xs">
          <div className="flex justify-between items-center mb-4 pb-3 border-b border-neutral-100 dark:border-slate-800">
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
                {result ? t('판매 반품 완료') : t('판매 반품')}
              </h3>
              <p className="text-[11px] text-slate-400 font-mono mt-0.5">{shipment.shipment_no} · {shipment.client_name}</p>
            </div>
            <button onClick={() => { if (result) onSuccess?.(); onClose(); }} className="p-1.5 text-slate-400 hover:text-black dark:hover:text-white rounded-lg"><X className="w-5 h-5" /></button>
          </div>

          {result ? (
            <div className="space-y-4 py-2">
              <div className="p-4 bg-emerald-50 dark:bg-emerald-950/30 rounded-2xl border border-emerald-200 text-emerald-800 dark:text-emerald-300">
                <div className="flex items-center gap-2 font-bold text-sm mb-1">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>{t('반품이 성공적으로 처리되었습니다')}</span>
                </div>
                <p className="font-mono text-xs text-emerald-700 dark:text-emerald-400">{result.returnNo}</p>
              </div>
              <div className="space-y-2 border border-slate-100 dark:border-slate-800 rounded-xl p-3.5 text-slate-600 dark:text-slate-300">
                {[
                  [t('거래처 미수금 차감'), <strong key="a" className="text-red-500 font-mono">-{formatCurrency(result.total_amount)}</strong>],
                  [t('재고 복귀'), result.restocked ? t('재고 복귀 완료') : t('재고에 넣지 않음(불량/미지정)')],
                  [t('회계 반품 전표'), result.journalCreated ? t('생성됨') : t('생성 안 됨')],
                ].map(([k, v], i) => <div key={i} className="flex justify-between"><span>{k}</span>{v}</div>)}
              </div>
              <div className="flex justify-end pt-2">
                <button onClick={() => { onSuccess?.(); onClose(); }}
                  className="px-5 py-2 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-bold">
                  {t('확인')}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3.5">
              <div className="overflow-x-auto border border-neutral-100 dark:border-slate-800 rounded-xl">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-400 text-[10px]">
                    <tr>
                      <th className="p-2">{t('품목')}</th><th className="p-2 text-right">{t('출하')}</th>
                      <th className="p-2 text-right">{t('기반품')}</th><th className="p-2 text-right">{t('가능')}</th>
                      <th className="p-2 text-center w-20">{t('반품 수량')}</th><th className="p-2 text-right">{t('금액')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {returnItems.map((it) => {
                      const avail = Math.max(0, it.qty - it.returned_qty);
                      return (
                        <tr key={it.item_id}>
                          <td className="p-2 font-medium">{it.item_name}</td>
                          <td className="p-2 text-right font-mono">{it.qty}</td>
                          <td className="p-2 text-right font-mono text-slate-400">{it.returned_qty}</td>
                          <td className="p-2 text-right font-mono font-bold">{avail}</td>
                          <td className="p-2 text-center">
                            {avail === 0 ? <span className="text-slate-300">—</span> : (
                              <input type="number" min="0" max={avail} value={it.return_qty || ''}
                                onChange={(e) => handleQtyChange(it.item_id, e.target.value)}
                                className="w-14 px-1.5 py-0.5 text-center border rounded-lg font-mono" />
                            )}
                          </td>
                          <td className="p-2 text-right font-mono">{formatCurrency(it.return_qty * it.unit_price)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">{t('반품 사유*')}</label>
                  <select value={reasonCode} onChange={(e) => handleReasonChange(e.target.value)}
                    className="w-full p-1.5 border rounded-lg bg-transparent">
                    {reasons.map((r) => <option key={r.code} value={r.code}>{r.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">{t('메모')}</label>
                  <input type="text" value={memo} onChange={(e) => setMemo(e.target.value)}
                    placeholder={reasonCode === 'OTHER' ? t('사유 필수 입력') : t('메모')}
                    className="w-full p-1.5 border rounded-lg bg-transparent" />
                </div>
              </div>

              <div className="p-2.5 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/20">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={restock} disabled={isRestockDisabled}
                    onChange={(e) => { setRestock(e.target.checked); setRestockOverridden(true); }}
                    className="rounded text-blue-600" />
                  <span className="font-bold">{t('재고에 다시 넣기')}</span>
                </label>
                {isRestockDisabled && (
                  <p className="text-[10px] text-amber-600 dark:text-amber-400 mt-1">
                    {!canManageWh ? t('물류 창고 관리 권한(canManageWarehouse)이 필요합니다.')
                      : t('품목 재고 ID가 없어 재입고 없이 금액만 반품됩니다.')}
                  </p>
                )}
              </div>

              <div className="flex justify-between items-center pt-2 border-t text-slate-600">
                <div>
                  <span className="text-slate-400">{t('차감 예상액:')} </span>
                  <strong className="text-red-500 font-mono text-sm">-{formatCurrency(previewTotal)}</strong>
                </div>
                <div className="flex gap-2">
                  <button onClick={onClose} className="px-3.5 py-1.5 rounded-xl border font-bold">{t('닫기')}</button>
                  <button onClick={handleSubmit} disabled={totalReturnQty === 0 || submitMutation.isPending}
                    className="px-4 py-1.5 rounded-xl bg-blue-600 text-white font-bold disabled:opacity-40 flex items-center gap-1.5">
                    {submitMutation.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{t('반품 확정')}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </ModalPortal>
  );
}
