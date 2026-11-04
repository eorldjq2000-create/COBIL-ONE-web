"use client";

import React from 'react';
import { X, Clock, MapPin, Building, ShieldCheck, FileText } from 'lucide-react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { SerialItem } from './types';
import { SerialStatusBadge } from './SerialStatusBadge';

interface SerialDetailModalProps {
  serial: SerialItem | null;
  onClose: () => void;
}

export function SerialDetailModal({ serial, onClose }: SerialDetailModalProps) {
  const { t } = useLanguage();

  if (!serial) return null;

  const history = Array.isArray(serial.history) ? serial.history : [];

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-100 dark:border-slate-800 shadow-2xl max-w-lg w-full max-h-[90vh] overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-150">
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {t('시리얼 상세 이력')}
              </h3>
              <SerialStatusBadge status={serial.status} />
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-6 overflow-y-auto space-y-6 text-sm">
            <div className="bg-slate-50 dark:bg-slate-800/50 p-4 rounded-2xl space-y-2 border border-slate-100 dark:border-slate-800">
              <div className="flex justify-between items-center">
                <span className="text-xs text-slate-500 font-medium">{t('시리얼 번호')}</span>
                <span className="font-mono font-bold text-slate-900 dark:text-white">{serial.serial || serial.serial_number}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-xs text-slate-500 font-medium">{t('품목')}</span>
                <span className="font-medium text-slate-800 dark:text-slate-200">{serial.item_name || serial.item_id}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-xs text-slate-500 font-medium">{t('창고')}</span>
                <span className="font-medium text-slate-800 dark:text-slate-200">{serial.warehouse_id || serial.list_id || '-'}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-xs text-slate-500 font-medium">{t('거래처')}</span>
                <span className="font-medium text-slate-800 dark:text-slate-200">{serial.client_name || '-'}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-xs text-slate-500 font-medium">{t('보증 만료일')}</span>
                <span className="font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400">{serial.warranty_until || '-'}</span>
              </div>
            </div>

            <div>
              <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                <Clock className="w-4 h-4" />
                {t('생애주기 이력 타임라인')}
              </h4>

              {history.length === 0 ? (
                <div className="text-center py-6 text-slate-400 text-xs">
                  {t('기록된 이력이 없습니다.')}
                </div>
              ) : (
                <div className="space-y-3 relative before:absolute before:inset-0 before:left-3.5 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-800">
                  {history.map((evt, idx) => (
                    <div key={idx} className="relative flex items-start gap-3 pl-8">
                      <div className="absolute left-2 top-1.5 w-3 h-3 rounded-full border-2 border-white dark:border-slate-900 bg-indigo-500" />
                      <div className="bg-slate-50 dark:bg-slate-800/60 p-3 rounded-xl border border-slate-100 dark:border-slate-800 flex-1">
                        <div className="flex justify-between items-center mb-1">
                          <span className="font-bold text-xs text-indigo-600 dark:text-indigo-400">
                            {evt.action === 'RECEIVED' ? t('입고') : evt.action === 'SHIPPED' ? t('출하') : evt.action === 'RETURNED' ? t('반품') : evt.action === 'OUT' ? t('출고') : t('폐기')}
                          </span>
                          <span className="text-[11px] text-slate-400 font-mono">
                            {evt.at ? String(evt.at).slice(0, 10) : '-'}
                          </span>
                        </div>
                        {evt.ref && (
                          <div className="text-xs text-slate-600 dark:text-slate-300">
                            {t('참조')}: {evt.ref}
                          </div>
                        )}
                        {evt.memo && (
                          <div className="text-xs text-slate-500 mt-1 italic">
                            {evt.memo}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
