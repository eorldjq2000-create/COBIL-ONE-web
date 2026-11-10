import React, { useState } from 'react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { apiFetch } from '@/lib/apiClient';
import { hasPermission } from '@/utils/permissions/clientPermissions';
import { getRowActions, actionErrorMessage, LEGACY_READY_NO_LINES_MSG, buildConfirmPayload, type RowAction } from './shipmentRowActions.logic';
import { getShipmentStatus } from '@/lib/logistics/shipmentStatus';
import { WaybillModal } from './WaybillModal';
import { ShipmentSerialModal } from './ShipmentSerialModal';

const BTN_CLS = [
  'px-2.5 py-1.5 rounded-xl border text-xs font-bold transition-all shadow-sm disabled:opacity-50',
  'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white',
].join(' ');

const WAYBILL_BTN_CLS = [
  'px-2.5 py-1.5 rounded-xl border text-xs font-bold transition-all shadow-sm',
  'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-600 hover:text-white',
].join(' ');

const ACTION_META: Record<RowAction, { path: string }> = {
  confirm: { path: 'confirm' },
  deliver: { path: 'deliver' },
};

export function ShipmentRowActions({ shipment }: { shipment: any }) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [armed, setArmed] = useState<RowAction | null>(null);
  const [isWaybillOpen, setIsWaybillOpen] = useState(false);
  const [isSerialModalOpen, setIsSerialModalOpen] = useState(false);

  const canManage = hasPermission(appUser, 'canManageWarehouse');
  const actions = getRowActions(shipment, canManage);
  const status = getShipmentStatus(shipment);
  const showWaybill = canManage && (status === 'READY' || status === 'SHIPPED' || status === 'PARTIAL_SHIPPED');

  const toastText = (msg: string) =>
    msg === LEGACY_READY_NO_LINES_MSG ? t('품목이 없는 옛 출하 지시입니다. 새 출하 지시 화면에서 다시 등록하세요.') : msg;

  const run = async (action: RowAction) => {
    if (submitting) return;
    if (armed !== action) {
      setArmed(action);
      return;
    }
    setSubmitting(true);
    try {
      if (action === 'confirm') {
        const payload = buildConfirmPayload(shipment);
        if (payload.lines.length === 0) {
          toast.error(toastText(LEGACY_READY_NO_LINES_MSG));
          return;
        }
        const res = await apiFetch(`/api/v2/shipments/${shipment.id}/confirm`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (res.ok) {
          toast.success(t('출하가 확정되었습니다.'));
        } else {
          const body = await res.json().catch(() => ({}));
          if (body?.code === 'SERIALS_REQUIRED') {
            setIsSerialModalOpen(true);
            return;
          }
          toast.error(toastText(actionErrorMessage(body?.code, body?.error)));
        }
      } else {
        const res = await apiFetch(`/api/logistics/shipments/${shipment.id}/${ACTION_META[action].path}`, { method: 'POST' });
        if (res.ok) {
          toast.success(t('배송 완료로 처리했습니다.'));
        } else {
          const body = await res.json().catch(() => ({}));
          toast.error(toastText(actionErrorMessage(body?.code, body?.error)));
        }
      }
    } catch (err) {
      toast.error(toastText(actionErrorMessage(undefined, err instanceof Error ? err.message : undefined)));
    } finally {
      setSubmitting(false);
      setArmed(null);
    }
  };

  const handleConfirmWithSerials = async (serialsMap: Record<string, string[]>) => {
    setSubmitting(true);
    try {
      const payload = buildConfirmPayload(shipment, serialsMap);
      const res = await apiFetch(`/api/v2/shipments/${shipment.id}/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        toast.success(t('출하가 확정되었습니다.'));
        setIsSerialModalOpen(false);
      } else {
        const body = await res.json().catch(() => ({}));
        toast.error(toastText(actionErrorMessage(body?.code, body?.error)));
      }
    } catch (err) {
      toast.error(toastText(actionErrorMessage(undefined, err instanceof Error ? err.message : undefined)));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      {showWaybill && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setIsWaybillOpen(true);
          }}
          className={WAYBILL_BTN_CLS}
        >
          {t('운송장')}
        </button>
      )}
      {actions.map((action) => (
        <button
          key={action}
          type="button"
          disabled={submitting}
          onClick={(e) => {
            e.stopPropagation();
            void run(action);
          }}
          className={BTN_CLS}
        >
          {armed === action
            ? (action === 'confirm' ? t('한 번 더 누르면 확정') : t('한 번 더 누르면 배송 완료'))
            : (action === 'confirm' ? t('출하 확정') : t('배송 완료'))}
        </button>
      ))}
      {isWaybillOpen && (
        <WaybillModal
          isOpen={isWaybillOpen}
          onClose={() => setIsWaybillOpen(false)}
          shipment={shipment}
        />
      )}
      {isSerialModalOpen && (
        <ShipmentSerialModal
          isOpen={isSerialModalOpen}
          onClose={() => setIsSerialModalOpen(false)}
          shipment={shipment}
          onConfirm={handleConfirmWithSerials}
          submitting={submitting}
        />
      )}
    </>
  );
}
