import React, { useState } from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';

export interface WebhookCreateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (input: { url: string; events: string[] }) => Promise<void>;
  initialUrl?: string;
  initialEvents?: string[];
}

export const DEFAULT_WEBHOOK_EVENTS = [
  'sales_order.confirmed',
  'shipment.created',
  'approval.completed',
  'tax_invoice.registered',
];

export const ALL_WEBHOOK_EVENTS = [
  'sales_order.confirmed',
  'shipment.created',
  'inventory.adjusted',
  'approval.completed',
  'tax_invoice.registered',
] as const;

export function isValidHttpsUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:';
  } catch {
    return false;
  }
}

export function WebhookCreateModal({
  isOpen,
  onClose,
  onCreate,
  initialUrl,
  initialEvents,
}: WebhookCreateModalProps) {
  const { t } = useLanguage();
  const [url, setUrl] = useState(initialUrl ?? '');
  const [events, setEvents] = useState<string[]>(initialEvents ?? DEFAULT_WEBHOOK_EVENTS);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const toggleEvent = (ev: string) => {
    setEvents((prev) =>
      prev.includes(ev) ? prev.filter((item) => item !== ev) : [...prev, ev]
    );
  };

  const isUrlValid = isValidHttpsUrl(url.trim());
  const hasEvents = events.length > 0;
  const isSubmitDisabled = !isUrlValid || !hasEvents || submitting;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isUrlValid) {
      setErrorMsg(t('HTTPS 프로토콜의 유효한 URL을 입력하세요.'));
      return;
    }
    if (!hasEvents) {
      setErrorMsg(t('최소 1개 이상의 이벤트를 선택하세요.'));
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await onCreate({ url: url.trim(), events });
      setUrl('');
      setEvents(DEFAULT_WEBHOOK_EVENTS);
      onClose();
    } catch {
      setErrorMsg(t('웹훅 엔드포인트 등록에 실패했습니다.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div
        data-testid="webhook-create-modal"
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      >
        <div className="w-full max-w-lg rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 p-6 shadow-xl space-y-4">
          <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            {t('새 웹훅 등록')}
          </h3>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                {t('웹훅 URL (HTTPS)')}
              </label>
              <input
                type="url"
                data-testid="webhook-url-input"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://example.com/api/webhook"
                className="w-full text-xs px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 font-mono"
              />
              <p className="text-[11px] text-zinc-400">
                {t('보안을 위해 HTTPS 엔드포인트만 등록할 수 있습니다.')}
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                {t('수신할 이벤트')}
              </label>
              <div className="space-y-2 border border-zinc-200 dark:border-zinc-700 rounded-lg p-3 text-xs">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" data-testid="event-checkbox-sales_order.confirmed" checked={events.includes('sales_order.confirmed')} onChange={() => toggleEvent('sales_order.confirmed')} />
                  <span>{t('주문 확정')}</span>
                  <span className="text-zinc-400 font-mono text-[11px]">(sales_order.confirmed)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" data-testid="event-checkbox-shipment.created" checked={events.includes('shipment.created')} onChange={() => toggleEvent('shipment.created')} />
                  <span>{t('출고 생성')}</span>
                  <span className="text-zinc-400 font-mono text-[11px]">(shipment.created)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" data-testid="event-checkbox-inventory.adjusted" checked={events.includes('inventory.adjusted')} onChange={() => toggleEvent('inventory.adjusted')} />
                  <span>{t('재고 조정')}</span>
                  <span className="text-zinc-400 font-mono text-[11px]">(inventory.adjusted)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" data-testid="event-checkbox-approval.completed" checked={events.includes('approval.completed')} onChange={() => toggleEvent('approval.completed')} />
                  <span>{t('결재 완료')}</span>
                  <span className="text-zinc-400 font-mono text-[11px]">(approval.completed)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" data-testid="event-checkbox-tax_invoice.registered" checked={events.includes('tax_invoice.registered')} onChange={() => toggleEvent('tax_invoice.registered')} />
                  <span>{t('세금계산서 등록')}</span>
                  <span className="text-zinc-400 font-mono text-[11px]">(tax_invoice.registered)</span>
                </label>
              </div>
            </div>

            {errorMsg && (
              <p className="text-xs text-red-600 dark:text-red-400">{errorMsg}</p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-600 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-700 transition"
              >
                {t('취소')}
              </button>
              <button
                type="submit"
                data-testid="webhook-submit-button"
                disabled={isSubmitDisabled}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 transition"
              >
                {submitting ? t('등록 중...') : t('등록하기')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}

export default WebhookCreateModal;
