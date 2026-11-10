'use client';
import React, { useState, useRef } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { toast } from 'sonner';
import { v2Fetch } from '@/lib/v2/client';

interface AccessLogReviewPanelProps {
  period: { from: string; to: string };
  anomalies: any[];
  onReviewed: () => void;
}

export function AccessLogReviewPanel({ period, anomalies, onReviewed }: AccessLogReviewPanelProps) {
  const { t } = useLanguage();
  const [result, setResult] = useState<'OK' | 'ISSUE_FOUND'>('OK');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);
  const idempotencyKeyRef = useRef<string>('');

  if (!idempotencyKeyRef.current) {
    idempotencyKeyRef.current = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `rev-${Date.now()}`;
  }

  const handleSubmit = async () => {
    if (result === 'ISSUE_FOUND' && !note.trim()) {
      toast.error(t('조치 필요 시 메모를 입력해주세요.'));
      return;
    }
    setLoading(true);
    try {
      await v2Fetch('/api/v2/operations/access-log-reviews', {
        method: 'POST',
        headers: {
          'Idempotency-Key': idempotencyKeyRef.current,
        },
        body: JSON.stringify({ period, result, note, findings: anomalies }),
      });
      // 성공 시 다음 제출을 위한 새 멱등키 발급
      idempotencyKeyRef.current = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `rev-${Date.now()}`;
      toast.success(t('점검 결과가 기록되었습니다.'));
      onReviewed();
    } catch {
      toast.error(t('오류가 발생했습니다.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-4 bg-white dark:bg-neutral-900 rounded-xl mt-6 border border-neutral-200 dark:border-neutral-800">
      <h3 className="font-bold text-sm mb-4">{t('점검 결과 기록')}</h3>
      <div className="flex gap-4 mb-4 text-sm">
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="radio" checked={result === 'OK'} onChange={() => setResult('OK')} />
          {t('이상 없음')}
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="radio" checked={result === 'ISSUE_FOUND'} onChange={() => setResult('ISSUE_FOUND')} />
          {t('조치 필요')}
        </label>
      </div>
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder={t('조치 메모 (500자 이내)')}
        maxLength={500}
        className="w-full p-3 border rounded-xl mb-4 dark:bg-neutral-800 dark:border-neutral-700 text-sm h-24"
      />
      <div className="flex justify-end">
        <button
          onClick={handleSubmit}
          disabled={loading}
          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm rounded-xl shadow transition"
        >
          {loading ? t('저장 중...') : t('점검 완료 기록')}
        </button>
      </div>
    </div>
  );
}
