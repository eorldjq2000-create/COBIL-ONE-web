'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Eye, EyeOff, CheckCircle2, AlertTriangle, XCircle } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { normalizeRrn, formatMasked, checkRrn } from './rrnEntry.logic';

interface RrnEntryRowProps {
  uid: string;
  name: string;
  rowNumber: number;
  value: string;
  onChange: (val: string) => void;
  serverError?: string;
}

export default function RrnEntryRow({
  name,
  rowNumber,
  value,
  onChange,
  serverError,
}: RrnEntryRowProps) {
  const { t } = useLanguage();
  const [revealed, setRevealed] = useState(false);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleToggleReveal = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (!revealed) {
      setRevealed(true);
      timerRef.current = setTimeout(() => {
        setRevealed(false);
      }, 3000);
    } else {
      setRevealed(false);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    if (!raw.includes('*')) {
      onChange(normalizeRrn(raw));
      return;
    }

    const currentFormatted = formatMasked(value, revealed);
    if (raw.length < currentFormatted.length) {
      const diff = currentFormatted.length - raw.length;
      onChange(value.slice(0, Math.max(0, value.length - diff)));
    } else if (raw.length > currentFormatted.length) {
      const tail = raw.slice(currentFormatted.length);
      const digitsOnly = tail.replace(/\D/g, '');
      if (digitsOnly.length > 0) {
        onChange((value + digitsOnly).slice(0, 13));
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !revealed && value.length > 0) {
      const input = e.currentTarget;
      if (input.selectionStart === input.value.length && input.selectionEnd === input.value.length) {
        e.preventDefault();
        onChange(value.slice(0, -1));
      }
    }
  };

  const check = value.length === 13 ? checkRrn(value) : null;
  const isComplete = value.length === 13;
  const hasError = check?.level === 'error' || Boolean(serverError);
  const isWarning = check?.level === 'warning';
  const isValid = isComplete && !hasError && !isWarning;

  const displayVal = formatMasked(value, revealed);

  return (
    <div className="p-3 bg-neutral-50 dark:bg-neutral-800/40 border border-neutral-200 dark:border-neutral-700/60 rounded-xl space-y-1.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-[120px]">
          <span className="text-neutral-400 font-mono text-[11px] w-5">
            {rowNumber}
          </span>
          <span className="font-bold text-neutral-800 dark:text-neutral-200">
            {name}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-1 max-w-sm">
          <input
            type="text"
            value={displayVal}
            onChange={handleInputChange}
            onKeyDown={handleKeyDown}
            autoComplete="off"
            inputMode="numeric"
            spellCheck={false}
            placeholder="900101-1******"
            className={`w-full min-h-[44px] px-3 font-mono text-xs rounded-xl border bg-white dark:bg-neutral-900 outline-none transition-colors ${
              hasError
                ? 'border-rose-400 focus:border-rose-600 dark:border-rose-600'
                : isWarning
                ? 'border-amber-400 focus:border-amber-600 dark:border-amber-600'
                : isValid
                ? 'border-emerald-400 focus:border-emerald-600 dark:border-emerald-600'
                : 'border-neutral-200 dark:border-neutral-700 focus:border-blue-500'
            }`}
          />

          <button
            type="button"
            onClick={handleToggleReveal}
            title={revealed ? t('가리기') : t('3초간 보기')}
            aria-label={t('보기')}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            {revealed ? <EyeOff className="w-4 h-4 text-blue-600" /> : <Eye className="w-4 h-4" />}
          </button>

          <div className="w-6 flex items-center justify-center shrink-0">
            {isValid && <CheckCircle2 className="w-4 h-4 text-emerald-500" />}
            {isWarning && <AlertTriangle className="w-4 h-4 text-amber-500" />}
            {hasError && <XCircle className="w-4 h-4 text-rose-500" />}
          </div>
        </div>
      </div>

      {/* Row-level errors/warnings */}
      {check?.level === 'error' && (
        <div className="pl-7 text-[11px] font-medium text-rose-600 dark:text-rose-400 flex items-center gap-1">
          <span>✕ {check.code === 'INVALID_LENGTH' ? t('주민등록번호 13자리를 입력하세요') : check.code === 'INVALID_BIRTHDATE' ? t('생년월일이 올바르지 않습니다') : check.code === 'FUTURE_DATE' ? t('미래 날짜의 생년월일입니다') : t('형식이 올바르지 않습니다')}</span>
        </div>
      )}
      {check?.level === 'warning' && (
        <div className="pl-7 text-[11px] font-medium text-amber-600 dark:text-amber-400 flex items-center gap-1">
          <span>⚠️ {t('2020년 10월 이후 발급 번호면 정상일 수 있음')}</span>
        </div>
      )}
      {serverError && (
        <div className="pl-7 text-[11px] font-medium text-rose-600 dark:text-rose-400 flex items-center gap-1">
          <span>✕ {serverError}</span>
        </div>
      )}
    </div>
  );
}
