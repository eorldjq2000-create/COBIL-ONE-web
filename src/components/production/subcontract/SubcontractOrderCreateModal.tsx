"use client";

import React, { useState } from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { useV2List } from '@/hooks/v2/useV2List';
import { v2Mutate } from '@/lib/v2/client';
import { X } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

interface PartyItem { id: string; party_code?: string; legal_name?: string; trade_name?: string; }
interface MasterItem { id: string; sku?: string; code?: string; name?: string; }

export function SubcontractOrderCreateModal({ isOpen, onClose, onSuccess }: Props) {
  const { t } = useLanguage();
  const { data: partiesData } = useV2List<PartyItem>('parties');
  const { data: itemsData } = useV2List<MasterItem>('items');
  const { mutate: createOrder, loading: submitting } = useV2Mutation('subcontract-orders');

  const [subcontractorId, setSubcontractorId] = useState('');
  const [orderDate, setOrderDate] = useState(new Date().toISOString().slice(0, 10));
  const [itemId, setItemId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unitPrice, setUnitPrice] = useState('0');
  const [errorMsg, setErrorMsg] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!subcontractorId) { setErrorMsg(t('외주처를 선택해주세요.')); return; }
    if (!itemId) { setErrorMsg(t('외주 품목을 선택해주세요.')); return; }
    const qty = Number(quantity);
    if (!Number.isFinite(qty) || qty <= 0) { setErrorMsg(t('수량은 1 이상이어야 합니다.')); return; }

    try {
      const created = await createOrder({ subcontractor_id: subcontractorId, order_date: orderDate }) as { id?: string } | null;
      if (created?.id) {
        await v2Mutate('/api/v2/r/subcontract-order-lines', {
          method: 'POST',
          body: JSON.stringify({ subcontract_order_id: created.id, item_id: itemId, quantity: qty, unit_price: Number(unitPrice) || 0 }),
        });
      }
      onSuccess();
      onClose();
    } catch (err: unknown) {
      console.error(err);
      setErrorMsg(t('외주 발주 생성 중 오류가 발생했습니다.'));
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl dark:bg-slate-900">
          <div className="flex items-center justify-between border-b pb-3 dark:border-slate-800">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">{t('신규 외주 발주 등록')}</h3>
            <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600">
              <X className="h-5 w-5" />
            </button>
          </div>
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            {errorMsg && <div className="rounded bg-rose-50 p-2 text-sm text-rose-600">{errorMsg}</div>}
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">{t('외주처')}</label>
              <select
                aria-label={t('외주처')}
                value={subcontractorId}
                onChange={(e) => setSubcontractorId(e.target.value)}
                className="mt-1 w-full rounded border p-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">{t('외주처 선택')}</option>
                {(partiesData || []).map((p: PartyItem) => (
                  <option key={p.id} value={p.id}>{p.legal_name || p.party_code || p.id}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">{t('발주일자')}</label>
              <input
                type="date"
                aria-label={t('발주일자')}
                value={orderDate}
                onChange={(e) => setOrderDate(e.target.value)}
                className="mt-1 w-full rounded border p-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">{t('외주 품목')}</label>
              <select
                aria-label={t('외주 품목')}
                value={itemId}
                onChange={(e) => setItemId(e.target.value)}
                className="mt-1 w-full rounded border p-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">{t('품목 선택')}</option>
                {(itemsData || []).map((it: MasterItem) => (
                  <option key={it.id} value={it.id}>{`${it.sku || it.code || it.id.slice(0, 8)} - ${it.name || ''}`}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">{t('발주 수량')}</label>
                <input type="number" min="1" step="any" value={quantity} onChange={(e) => setQuantity(e.target.value)}
                  className="mt-1 w-full rounded border p-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">{t('임가공 단가(원)')}</label>
                <input type="number" min="0" step="any" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)}
                  className="mt-1 w-full rounded border p-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t pt-3 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="rounded bg-slate-100 px-4 py-2 text-sm text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
              >
                {t('취소')}
              </button>
              <button
                type="submit"
                disabled={submitting || !subcontractorId}
                className="rounded bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow hover:bg-blue-700 disabled:opacity-50"
              >
                {submitting ? t('저장 중...') : t('외주 발주 등록')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
