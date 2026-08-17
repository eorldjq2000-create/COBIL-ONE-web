"use client";
import React, { useState } from 'react';
import { useRentalAging, ContractType } from '@/hooks/useRentalAging';
import { useLanguage } from '@/contexts/LanguageContext';
import { Clock, AlertTriangle } from 'lucide-react';

export default function RentalAgingTracker() {
  const { t } = useLanguage();
  const [input, setInput] = useState({
    billingDate: new Date().toISOString().slice(0, 10),
    contractType: "PeriodicRent" as ContractType,
    demandSentDate: ""
  });

  const { ageDays, expirationLimit, isExpired, demandRemainingDays, demandProgress } = useRentalAging(input);

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-sm">
      <div className="flex items-center gap-3 mb-6">
        <div className="p-3 bg-purple-50 dark:bg-purple-900/30 text-purple-600 rounded-xl">
          <Clock className="w-6 h-6" />
        </div>
        <div>
          <h2 className="text-xl font-extrabold text-neutral-900 dark:text-white">{t('widget.rental.title')}</h2>
          <p className="text-xs text-neutral-500 mt-1">{t('widget.rental.desc')}</p>
        </div>
      </div>
      
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="space-y-4">
          <div>
            <label htmlFor="rentalagingtracker-input-1" className="block text-xs font-bold text-neutral-500 mb-1">{t('widget.rental.billingDate')}</label>
            <input id="rentalagingtracker-input-1" type="date" value={input.billingDate} onChange={e => setInput({...input, billingDate: e.target.value})} className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm" />
          </div>
          <div>
            <label htmlFor="rentalagingtracker-select-2" className="block text-xs font-bold text-neutral-500 mb-1">{t('widget.rental.contractType')}</label>
            <select id="rentalagingtracker-select-2" value={input.contractType} onChange={e => setInput({...input, contractType: e.target.value as ContractType})} className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm">
              <option value="SimpleRent">{t('widget.rental.simple')}</option>
              <option value="PeriodicRent">{t('widget.rental.periodic')}</option>
              <option value="FinancialLease">{t('widget.rental.lease')}</option>
            </select>
          </div>
          <div>
            <label htmlFor="rentalagingtracker-input-3" className="block text-xs font-bold text-neutral-500 mb-1">{t('widget.rental.demandDate')}</label>
            <input id="rentalagingtracker-input-3" type="date" value={input.demandSentDate} onChange={e => setInput({...input, demandSentDate: e.target.value})} className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm" />
          </div>
        </div>

        <div className="space-y-4">
          <div className={`p-4 rounded-2xl border ${isExpired ? 'bg-red-50 border-red-200 text-red-700 dark:bg-red-950 dark:border-red-900 dark:text-red-300' : 'bg-blue-50 border-blue-200 text-blue-700 dark:bg-blue-950 dark:border-blue-900 dark:text-blue-300'}`}>
            <h4 className="font-bold flex items-center gap-2">
              {isExpired ? <AlertTriangle className="w-5 h-5" /> : null}
              {t('widget.rental.ageDays')}
            </h4>
            <p className="text-2xl font-black mt-2">{ageDays} / {expirationLimit} {t('widget.rental.days')}</p>
            <p className="text-xs mt-1">{isExpired ? t('widget.rental.expired') : t('widget.rental.active')}</p>
          </div>
          
          {demandRemainingDays !== null && (
            <div className="p-4 bg-orange-50 dark:bg-orange-950 border border-orange-200 dark:border-orange-900 rounded-2xl text-orange-700 dark:text-orange-300">
              <h4 className="font-bold">{t('widget.rental.demandCount')}</h4>
              <p className="text-2xl font-black mt-2">{demandRemainingDays} {t('widget.rental.daysLeft')}</p>
              <div className="w-full bg-orange-200 dark:bg-orange-900 rounded-full h-2 mt-3">
                <div className="bg-orange-500 h-2 rounded-full transition-all" style={{ width: `${demandProgress}%` }}></div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
