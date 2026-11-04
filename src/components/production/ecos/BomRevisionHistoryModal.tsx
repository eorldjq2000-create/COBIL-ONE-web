'use client';

import React, { useState } from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { BomVersionDoc } from '@/lib/production/ecos/types';
import { X, History, CheckCircle2, ChevronDown, ChevronRight, Layers } from 'lucide-react';

interface BomRevisionHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  productName: string;
  versions: BomVersionDoc[];
}

export default function BomRevisionHistoryModal({
  isOpen,
  onClose,
  productName,
  versions
}: BomRevisionHistoryModalProps) {
  const { t } = useLanguage();
  const [expandedRev, setExpandedRev] = useState<string | null>(null);

  if (!isOpen) return null;

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 font-jakarta">
        <div className="relative w-full max-w-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-2xl flex flex-col max-h-[85vh]">
          <div className="flex items-center justify-between p-4 border-b border-neutral-200 dark:border-neutral-800">
            <div className="flex items-center gap-2">
              <History className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <div>
                <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                  {t('BOM 개정 이력')}
                </h2>
                <p className="text-xs text-neutral-500">{productName}</p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800"
              aria-label={t('닫기')}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-4 flex-1 overflow-y-auto space-y-3">
            {versions.length === 0 ? (
              <div className="p-8 text-center text-xs text-neutral-400">
                {t('등록된 개정 이력이 없습니다.')}
              </div>
            ) : (
              versions.map((ver) => {
                const isExpanded = expandedRev === ver.rev;
                const isActive = ver.status === 'ACTIVE';

                return (
                  <div
                    key={ver.id || ver.rev}
                    className={`rounded-xl border transition ${
                      isActive
                        ? 'border-blue-300 dark:border-blue-900 bg-blue-50/50 dark:bg-blue-950/20'
                        : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900'
                    }`}
                  >
                    <div
                      className="p-3 flex items-center justify-between cursor-pointer"
                      onClick={() => setExpandedRev(isExpanded ? null : ver.rev)}
                    >
                      <div className="flex items-center gap-3">
                        <button className="text-neutral-400" aria-label={t('펼치기/접기')}>
                          {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                        </button>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-sm px-2 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200">
                            {t('개정')} {ver.rev}
                          </span>
                          {isActive && (
                            <span className="flex items-center gap-1 text-[11px] font-bold text-blue-600 dark:text-blue-400">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {t('현재 활성 버전')}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 text-xs text-neutral-500 font-mono">
                        <span>{t('적용일')}: {ver.effective_date}</span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-neutral-100 dark:bg-neutral-800">
                          {ver.status}
                        </span>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="p-3 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-950/30 text-xs space-y-2">
                        {ver.note && (
                          <div className="text-neutral-600 dark:text-neutral-400 italic">
                            {t('비고')}: {ver.note}
                          </div>
                        )}
                        <div className="font-semibold text-neutral-700 dark:text-neutral-300 flex items-center gap-1">
                          <Layers className="w-3.5 h-3.5" />
                          <span>{t('자재 명세')} ({ver.materials?.length || 0}{t('개')})</span>
                        </div>
                        <div className="space-y-1">
                          {(ver.materials || []).map((mat, idx) => (
                            <div key={idx} className="flex items-center justify-between p-1.5 rounded bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 text-[11px]">
                              <span>{mat.name} {mat.sku_code ? `(${mat.sku_code})` : ''}</span>
                              <span className="font-mono font-bold">{mat.qty} {mat.unit}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="p-3 border-t border-neutral-200 dark:border-neutral-800 flex justify-end">
            <button
              onClick={onClose}
              className="px-4 py-1.5 rounded-lg bg-neutral-200 dark:bg-neutral-800 text-xs font-semibold hover:bg-neutral-300 dark:hover:bg-neutral-700"
            >
              {t('닫기')}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
