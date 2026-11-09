'use client';

import React, { useState, useRef } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { v2Mutate } from '@/lib/v2/client';
import { useWarehouseScope } from '@/hooks/warehouse/useWarehouseScope';
import type { ItemRow, LocationRow } from '@/hooks/warehouse/v2Types';

export interface StockMovementFormProps {
  mode: 'RECEIPT' | 'ISSUE';
  items?: ItemRow[];
  locations?: LocationRow[];
  onSuccess?: () => void | Promise<void>;
  onClose?: () => void;
  submitButtonLabel?: string;
  apiEndpoint?: '/api/v2/inventory/movements' | '/api/v2/stock-receipts';
}

export default function StockMovementForm({
  mode,
  items = [],
  locations = [],
  onSuccess,
  onClose,
  submitButtonLabel,
  apiEndpoint,
}: StockMovementFormProps) {
  const { t } = useLanguage();
  const scope = useWarehouseScope();
  const [itemId, setItemId] = useState('');
  const [locationId, setLocationId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const idempotencyKeyRef = useRef<string | null>(null);
  const lastInputRef = useRef<string | null>(null);

  const isReceipt = mode === 'RECEIPT';
  const numQty = Number(quantity);
  const isValid = Boolean(
    itemId &&
    locationId &&
    Number.isFinite(numQty) &&
    numQty > 0
  );

  const getIdempotencyKey = () => {
    const inputSig = `${mode}:${itemId}:${locationId}:${quantity}`;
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
    if (!isValid || isSubmitting || !scope.enabled) return;

    setIsSubmitting(true);
    setErrorMsg(null);

    const idempotencyKey = getIdempotencyKey();

    try {
      if (apiEndpoint === '/api/v2/inventory/movements' || (!isReceipt && !apiEndpoint)) {
        await v2Mutate('/api/v2/inventory/movements', {
          method: 'POST',
          companyId: scope.companyId,
          branchId: scope.branchId,
          headers: { 'Idempotency-Key': idempotencyKey },
          body: JSON.stringify({
            item_id: itemId,
            [isReceipt ? 'to_location_id' : 'from_location_id']: locationId,
            quantity: numQty,
            movement_type: isReceipt ? 'RECEIPT' : 'ISSUE',
          }),
        });
      } else {
        await v2Mutate('/api/v2/stock-receipts', {
          method: 'POST',
          companyId: scope.companyId,
          branchId: scope.branchId,
          headers: { 'Idempotency-Key': idempotencyKey },
          body: JSON.stringify({
            item_id: itemId,
            to_location_id: locationId,
            quantity: numQty,
          }),
        });
      }

      idempotencyKeyRef.current = null;
      lastInputRef.current = null;
      setItemId('');
      setLocationId('');
      setQuantity('');
      if (onSuccess) await onSuccess();
      if (onClose) onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || t('처리 중 오류가 발생했습니다.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const buttonText = submitButtonLabel ?? (isReceipt ? t('입고 확정') : t('출고 확정'));

  return (
    <form onSubmit={handleSubmit} className="p-4 border rounded-xl bg-white dark:bg-neutral-900 space-y-4 shadow-sm">
      <div className="flex justify-between items-center">
        <h3 className="text-lg font-semibold">{isReceipt ? t('신규 입고 등록') : t('신규 출고 등록')}</h3>
        {onClose && (
          <button type="button" onClick={onClose} className="text-sm text-neutral-500 hover:text-neutral-700">
            {t('닫기')}
          </button>
        )}
      </div>

      {errorMsg && <div className="text-sm text-red-600 bg-red-50 p-2 rounded">{errorMsg}</div>}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label htmlFor="stock-form-item" className="block text-sm font-medium mb-1">{t('품목')}</label>
          <select
            id="stock-form-item"
            aria-label={t('품목')}
            value={itemId}
            onChange={(e) => setItemId(e.target.value)}
            className="w-full border rounded-lg p-2 bg-transparent text-sm"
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
          <label htmlFor="stock-form-location" className="block text-sm font-medium mb-1">
            {isReceipt ? t('입고 위치') : t('출고 위치')}
          </label>
          <select
            id="stock-form-location"
            aria-label={isReceipt ? t('입고 위치') : t('출고 위치')}
            value={locationId}
            onChange={(e) => setLocationId(e.target.value)}
            className="w-full border rounded-lg p-2 bg-transparent text-sm"
          >
            <option value="">{t('위치 선택')}</option>
            {locations.map((loc) => (
              <option key={loc.id} value={loc.id}>
                {loc.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="stock-form-quantity" className="block text-sm font-medium mb-1">
            {isReceipt ? t('입고 수량') : t('출고 수량')}
          </label>
          <input
            id="stock-form-quantity"
            aria-label={isReceipt ? t('입고 수량') : t('출고 수량')}
            type="number"
            min="0.000001"
            step="any"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            placeholder="0"
            className="w-full border rounded-lg p-2 bg-transparent text-sm"
          />
        </div>
      </div>

      <div className="flex justify-end gap-2 pt-2">
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 border rounded-lg text-sm hover:bg-neutral-100"
          >
            {t('취소')}
          </button>
        )}
        <button
          type="submit"
          disabled={!isValid || isSubmitting || !scope.enabled}
          className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50"
        >
          {isSubmitting ? t('처리 중...') : buttonText}
        </button>
      </div>
    </form>
  );
}
