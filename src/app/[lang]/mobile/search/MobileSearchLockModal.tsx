"use client";

import React from 'react';
import { Lock, ShieldAlert } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { SearchItem } from '@/data/searchableShortcuts';
import ModalPortal from '@/components/common/ModalPortal';

interface MobileSearchLockModalProps {
  lockReason: { item: SearchItem; reason: 'no_subscription' | 'no_permission' };
  onClose: () => void;
}

export function MobileSearchLockModal({ lockReason, onClose }: MobileSearchLockModalProps) {
  const { t } = useLanguage();

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 w-full max-w-sm text-center space-y-4 shadow-2xl">
        {lockReason.reason === 'no_subscription' ? (
          <>
            <div className="w-14 h-14 bg-amber-500/10 rounded-full flex items-center justify-center mx-auto mb-2">
              <Lock className="w-7 h-7 text-amber-500" />
            </div>
            <h2 className="text-lg font-bold text-neutral-900 dark:text-white">{t('구독이 필요한 기능입니다')}</h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
              [{lockReason.item.name}] 모듈을 사용하시려면 기업 스토어에서 추가 모듈 구독을 진행해 주세요.
            </p>
          </>
        ) : (
          <>
            <div className="w-14 h-14 bg-rose-500/10 rounded-full flex items-center justify-center mx-auto mb-2">
              <ShieldAlert className="w-7 h-7 text-rose-500" />
            </div>
            <h2 className="text-lg font-bold text-neutral-900 dark:text-white">{t('접근 권한이 없는 메뉴입니다')}</h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
              회사는 [{lockReason.item.name}] 모듈을 구독 중이나, 현재 사용자 계정의 직급/직무 권한에 해당 기능 접근 권한이 부여되지 않았습니다. 관리자에게 권한 부여를 문의해 주세요.
            </p>
          </>
        )}

        <div className="pt-2 flex gap-2">
          <button
            onClick={onClose}
            className="w-full py-3 px-4 rounded-xl font-bold text-xs text-neutral-700 dark:text-neutral-300 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors"
          >
            {t('확인 / 닫기')}
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
