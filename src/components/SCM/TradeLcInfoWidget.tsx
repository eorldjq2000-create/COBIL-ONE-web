"use client";
import React, { useState } from 'react';
import { useTradeLcInfo } from '@/hooks/useTradeLcInfo';
import { useLanguage } from '@/contexts/LanguageContext';
import { ShieldAlert, Globe, CheckCircle } from 'lucide-react';

export default function TradeLcInfoWidget() {
  const { t } = useLanguage();
  const [input, setInput] = useState({
    presentationDate: new Date().toISOString().slice(0, 10),
    onboardDate: new Date().toISOString().slice(0, 10),
    presentationPeriod: 21,
    discrepancyNoticesCount: 0,
    bankHolidays: []
  });

  const { bankingDaysPassed, isLimitOver, preclusionWaiverText, staleRemainingDays, isStaleBL } = useTradeLcInfo(input);

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-sm">
      <div className="flex items-center gap-3 mb-6">
        <div className="p-3 bg-blue-50 dark:bg-blue-900/30 text-blue-600 rounded-xl">
          <Globe className="w-6 h-6" />
        </div>
        <div>
          <h2 className="text-xl font-extrabold text-neutral-900 dark:text-white">{t('widget.trade.title')}</h2>
          <p className="text-xs text-neutral-500 mt-1">{t('widget.trade.desc')}</p>
        </div>
      </div>
      
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="space-y-4">
          <div>
            <label htmlFor="tradelcinfowidget-input-1" className="block text-xs font-bold text-neutral-500 mb-1">{t('widget.trade.presentationDate')}</label>
            <input id="tradelcinfowidget-input-1" type="date" value={input.presentationDate} onChange={e => setInput({...input, presentationDate: e.target.value})} className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm" />
          </div>
          <div>
            <label htmlFor="tradelcinfowidget-input-2" className="block text-xs font-bold text-neutral-500 mb-1">{t('widget.trade.onboardDate')}</label>
            <input id="tradelcinfowidget-input-2" type="date" value={input.onboardDate} onChange={e => setInput({...input, onboardDate: e.target.value})} className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm" />
          </div>
          <div>
            <label htmlFor="tradelcinfowidget-input-3" className="block text-xs font-bold text-neutral-500 mb-1">{t('widget.trade.discrepancyCount')}</label>
            <input id="tradelcinfowidget-input-3" type="number" value={input.discrepancyNoticesCount} onChange={e => setInput({...input, discrepancyNoticesCount: parseInt(e.target.value) || 0})} className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm" />
          </div>
        </div>

        <div className="space-y-4">
          <div className={`p-4 rounded-2xl border ${isLimitOver ? 'bg-red-50 border-red-200 text-red-700 dark:bg-red-950 dark:border-red-900 dark:text-red-300' : 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950 dark:border-emerald-900 dark:text-emerald-300'}`}>
            <h4 className="font-bold flex items-center gap-2">
              {isLimitOver ? <ShieldAlert className="w-5 h-5" /> : <CheckCircle className="w-5 h-5" />}
              {t('widget.trade.bankingDays')}
            </h4>
            <p className="text-2xl font-black mt-2">{bankingDaysPassed} {t('widget.trade.days')}</p>
            <p className="text-xs mt-1">{isLimitOver ? t('widget.trade.limitOver') : t('widget.trade.limitSafe')}</p>
          </div>

          <div className={`p-4 rounded-2xl border ${isStaleBL ? 'bg-orange-50 border-orange-200 text-orange-700 dark:bg-orange-950 dark:border-orange-900 dark:text-orange-300' : 'bg-blue-50 border-blue-200 text-blue-700 dark:bg-blue-950 dark:border-blue-900 dark:text-blue-300'}`}>
            <h4 className="font-bold">{t('widget.trade.staleBl')}</h4>
            <p className="text-2xl font-black mt-2">{staleRemainingDays} {t('widget.trade.daysRemaining')}</p>
            <p className="text-xs mt-1">{isStaleBL ? t('widget.trade.staleWarning') : t('widget.trade.staleSafe')}</p>
          </div>
        </div>
      </div>
      
      {preclusionWaiverText && (
        <div className="mt-6 p-4 bg-neutral-50 dark:bg-neutral-800 rounded-2xl border border-neutral-200 dark:border-neutral-700">
          <h4 className="font-bold text-sm text-neutral-900 dark:text-white mb-2">{t('widget.trade.waiverNotice')}</h4>
          <p className="text-xs text-neutral-600 dark:text-neutral-400 whitespace-pre-line leading-relaxed">{preclusionWaiverText}</p>
        </div>
      )}
    </div>
  );
}
