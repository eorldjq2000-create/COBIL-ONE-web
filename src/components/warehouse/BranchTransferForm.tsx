'use client';

import React, { useState, useRef } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { v2Mutate } from '@/lib/v2/client';
import { useWarehouseScope } from '@/hooks/warehouse/useWarehouseScope';
import type { ItemRow, LocationRow } from '@/hooks/warehouse/v2Types';

export interface BranchTransferFormProps {
  items?: ItemRow[];
  locations?: LocationRow[];
  onSuccess?: () => void | Promise<void>;
}

export default function BranchTransferForm({
  items = [],
  locations = [],
  onSuccess,
}: BranchTransferFormProps) {
  const { t } = useLanguage();
  const scope = useWarehouseScope();
  const [itemId, setItemId] = useState('');
  const [fromLocationId, setFromLocationId] = useState('');
  const [toLocationId, setToLocationId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const idempotencyKeyRef = useRef<string | null>(null);
  const lastInputRef = useRef<string | null>(null);

  const numQty = Number(quantity);
  const isSameLocation = Boolean(fromLocationId && toLocationId && fromLocationId === toLocationId);
  const isValid = Boolean(
    itemId &&
    fromLocationId &&
    toLocationId &&
    !isSameLocation &&
    Number.isFinite(numQty) &&
    numQty > 0
  );

  const getIdempotencyKey = () => {
    const inputSig = `${itemId}:${fromLocationId}:${toLocationId}:${quantity}`;
    if (idempotencyKeyRef.current && lastInputRef.current === inputSig) {
      return idempotencyKeyRef.current;
    }
    const newKey = crypto.randomUUID();
    idempotencyKeyRef.current = newKey;
    lastInputRef.current = inputSig;
    return newKey;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (isSameLocation) {
      setErrorMsg(t('출발 위치와 도착 위치가 같을 수 없습니다.'));
      return;
    }

    if (!isValid || isSubmitting || !scope.enabled) return;

    setIsSubmitting(true);
    setErrorMsg(null);

    const idempotencyKey = getIdempotencyKey();

    try {
      await v2Mutate('/api/v2/inventory/movements', {
        method: 'POST',
        companyId: scope.companyId,
        branchId: scope.branchId,
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify({
          item_id: itemId,
          from_location_id: fromLocationId,
          to_location_id: toLocationId,
          quantity: numQty,
          movement_type: 'TRANSFER',
        }),
      });

      idempotencyKeyRef.current = null;
      lastInputRef.current = null;
      setQuantity('');
      if (onSuccess) await onSuccess();
    } catch (err: any) {
      setErrorMsg(err?.message || t('재고 이동 처리 중 오류가 발생했습니다.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="p-5 border rounded-xl bg-white dark:bg-neutral-900 space-y-4 shadow-sm">
      <h2 className="text-xl font-bold">{t('지점/창고 간 재고 이동')}</h2>

      {(errorMsg || isSameLocation) && (
        <div className="text-sm text-red-600 bg-red-50 dark:bg-red-950/40 p-2.5 rounded-lg">
          {errorMsg || (isSameLocation ? t('출발 위치와 도착 위치가 같을 수 없습니다.') : null)}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div>
          <label htmlFor="transfer-item" className="block text-sm font-medium mb-1">{t('품목')}</label>
          <select
            id="transfer-item"
            aria-label={t('품목')}
            value={itemId}
            onChange={(e) => setItemId(e.target.value)}
            className="w-full border rounded-lg p-2.5 bg-transparent text-sm"
          >
            <option value="">{t('품목 선택')}</option>
            {items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} ({item.sku})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="transfer-from-loc" className="block text-sm font-medium mb-1">{t('출발 위치')}</label>
          <select
            id="transfer-from-loc"
            aria-label={t('출발 위치')}
            value={fromLocationId}
            onChange={(e) => setFromLocationId(e.target.value)}
            className="w-full border rounded-lg p-2.5 bg-transparent text-sm"
          >
            <option value="">{t('출발 위치 선택')}</option>
            {locations.map((loc) => (
              <option key={loc.id} value={loc.id}>
                {loc.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="transfer-to-loc" className="block text-sm font-medium mb-1">{t('도착 위치')}</label>
          <select
            id="transfer-to-loc"
            aria-label={t('도착 위치')}
            value={toLocationId}
            onChange={(e) => setToLocationId(e.target.value)}
            className="w-full border rounded-lg p-2.5 bg-transparent text-sm"
          >
            <option value="">{t('도착 위치 선택')}</option>
            {locations.map((loc) => (
              <option key={loc.id} value={loc.id}>
                {loc.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="transfer-qty" className="block text-sm font-medium mb-1">{t('이동 수량')}</label>
          <input
            id="transfer-qty"
            aria-label={t('이동 수량')}
            type="number"
            min="0.000001"
            step="any"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            placeholder="0"
            className="w-full border rounded-lg p-2.5 bg-transparent text-sm"
          />
        </div>
      </div>

      <div className="flex justify-end pt-2">
        <button
          type="submit"
          disabled={!isValid || isSubmitting || !scope.enabled}
          className="px-5 py-2.5 bg-blue-600 text-white rounded-lg text-sm font-semibold hover:bg-blue-700 disabled:opacity-50 transition-colors"
        >
          {isSubmitting ? t('처리 중...') : t('재고 이동 실행')}
        </button>
      </div>
    </form>
  );
}
