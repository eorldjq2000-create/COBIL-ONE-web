"use client";

import React from 'react';
import { Lock } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";

interface PinSettingsFormProps {
  pinCurrent?: string;
  setPinCurrent?: (v: string) => void;
  pinNew?: string;
  setPinNew?: (v: string) => void;
  pinConfirm?: string;
  setPinConfirm?: (v: string) => void;
  isChangingPin?: boolean;
  handleChangePin?: (e: React.FormEvent) => void;
  hasPinSet?: boolean;
}

export default function PinSettingsForm({
  pinCurrent = "",
  setPinCurrent,
  pinNew = "",
  setPinNew,
  pinConfirm = "",
  setPinConfirm,
  isChangingPin = false,
  handleChangePin,
  hasPinSet = false,
}: PinSettingsFormProps) {
  const { t } = useLanguage();

  return (
    <div className="bg-neutral-50 dark:bg-neutral-950 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 flex flex-col justify-between">
      <form onSubmit={handleChangePin} className="space-y-4">
        <h3 className="text-sm font-bold flex items-center gap-1.5 text-neutral-850 dark:text-neutral-100">
          <Lock className="w-4 h-4 text-indigo-500" />
          {t('생산 승인 PIN 설정')}
        </h3>

        {hasPinSet && (
          <div>
            <label htmlFor="pinsettingsform-input-1" className="text-xs font-bold text-neutral-500 dark:text-neutral-400 block mb-1">{t('기존 PIN 번호')}</label>
            <input id="pinsettingsform-input-1" 
              type="password"
              maxLength={6}
              value={pinCurrent}
              onChange={(e) => setPinCurrent?.(e.target.value)}
              required
              placeholder={t('기존 PIN 번호를 입력해 주세요.')}
              className="w-full px-3 py-2 text-xs border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
            />
          </div>
        )}

        <div>
          <label htmlFor="pinsettingsform-input-2" className="text-xs font-bold text-neutral-500 dark:text-neutral-400 block mb-1">{t('새 PIN 번호 (4~6자리 숫자)')}</label>
          <input id="pinsettingsform-input-2" 
            type="password"
            maxLength={6}
            value={pinNew}
            onChange={(e) => setPinNew?.(e.target.value)}
            required
            placeholder={t('숫자 4~6자리를 입력해 주세요.')}
            className="w-full px-3 py-2 text-xs border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
          />
          <p className="text-[10px] text-neutral-400 mt-1">{t('* 공정 우회 2인 서명 승인 시 사용됩니다.')}</p>
        </div>

        <div>
          <label htmlFor="pinsettingsform-input-3" className="text-xs font-bold text-neutral-500 dark:text-neutral-400 block mb-1">{t('새 PIN 번호 재확인')}</label>
          <input id="pinsettingsform-input-3" 
            type="password"
            maxLength={6}
            value={pinConfirm}
            onChange={(e) => setPinConfirm?.(e.target.value)}
            required
            placeholder={t('새 PIN 번호를 한번 더 입력해 주세요.')}
            className="w-full px-3 py-2 text-xs border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
          />
        </div>

        <div className="pt-2 flex justify-end">
          <button 
            type="submit"
            disabled={isChangingPin}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg transition-colors disabled:opacity-50 text-xs shadow-sm"
          >
            {isChangingPin ? t('설정 중...') : t('PIN 저장')}
          </button>
        </div>
      </form>
    </div>
  );
}
