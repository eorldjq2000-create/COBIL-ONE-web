'use client';

import { useEffect, useId, useState } from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { useHrScope } from '@/hooks/hr/useHrScope';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { leaveErrorText } from '@/lib/hr/leaveErrorText';
import { V2Error } from '@/lib/v2/errors';

interface LeaveCancelApprovedModalProps {
  target: { id: string; name: string } | null;
  onClose: () => void;
  onDone: () => void | Promise<void>;
}

export function LeaveCancelApprovedModal({ target, onClose, onDone }: LeaveCancelApprovedModalProps) {
  const { t } = useLanguage();
  const titleId = useId();
  const reasonId = useId();
  const scope = useHrScope();
  const mutation = useV2Mutation('leave-requests', scope.context);
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (target?.id) {
      setIdempotencyKey(crypto.randomUUID());
      setReason('');
      setError(null);
    }
  }, [target?.id]);

  useEffect(() => {
    if (!target) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [target, onClose]);

  if (!target) return null;

  const trimmed = reason.trim();
  const handleSubmit = async () => {
    setError(null);
    try {
      await mutation.mutate(
        { reason: trimmed },
        { id: target.id, action: 'cancel', headers: { 'Idempotency-Key': idempotencyKey }, retries: 1 },
      );
      await onDone();
    } catch (err) {
      setError(leaveErrorText(t, err instanceof V2Error ? err.code : null));
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          className="w-full max-h-dvh overflow-y-auto bg-white p-4 sm:max-w-md sm:rounded space-y-3"
        >
          <h2 id={titleId} className="text-lg font-semibold">{t('승인 취소')}</h2>
          <p className="text-sm font-medium">{target.name}</p>
          <p className="text-sm text-gray-600">
            {t('취소하면 이 신청은 목록에서 빠집니다. 법정 연차는 사용분이 되돌아갑니다.')}
          </p>
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <div className="space-y-1">
            <label htmlFor={reasonId} className="block text-sm font-medium">{t('승인 취소 사유')}</label>
            <textarea
              id={reasonId}
              maxLength={500}
              autoFocus
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              className="w-full border rounded p-2 min-h-[88px]"
            />
            <span className="block text-xs text-gray-500 text-right">{trimmed.length}/500</span>
          </div>
          <div className="sticky bottom-0 flex justify-end gap-2 bg-white pt-2">
            <button
              type="button"
              disabled={trimmed.length === 0 || mutation.loading}
              onClick={() => void handleSubmit()}
              className="min-h-[44px] px-4 rounded bg-red-600 text-white disabled:opacity-50"
            >
              {t('승인 취소')}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded border"
            >
              {t('닫기')}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
