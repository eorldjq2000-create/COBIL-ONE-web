"use client";
import React, { useState } from 'react';
import { useFinanceFormulas } from '@/hooks/useFinanceFormulas';
import { useLanguage } from '@/contexts/LanguageContext';
import { Calculator, DollarSign } from 'lucide-react';

export default function FinanceFormulasWidget() {
  const { t, formatCurrency } = useLanguage();
  const { calcStraightLine, calcDecliningBalance, calcDailyLiquidity } = useFinanceFormulas();
  
  const [depInput, setDepInput] = useState({
    cost: 10000000,
    salvage: 1000000,
    life: 5,
    currentYear: 1,
    bookValuePrev: 10000000
  });

  const straightLine = calcStraightLine(depInput);
  const declining = calcDecliningBalance(depInput);
  
  const [liqInput, setLiqInput] = useState({
    bankBalance: 50000000,
    receivables: [10000000, 5000000],
    estimatesSales: [{ amount: 20000000, probWeight: 0.8 }],
    payables: [5000000],
    purchaseOrders: [{ amount: 10000000, probWeight: 0.9 }],
    dailyExpense: 1000000
  });
  
  const liquidity = calcDailyLiquidity(liqInput);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-sm">
        <div className="flex items-center gap-3 mb-6">
          <div className="p-3 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 rounded-xl">
            <Calculator className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-extrabold text-neutral-900 dark:text-white">{t('widget.finance.depTitle')}</h2>
            <p className="text-xs text-neutral-500 mt-1">{t('widget.finance.depDesc')}</p>
          </div>
        </div>
        
        <div className="space-y-4 mb-6">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="financeformulaswidget-input-1" className="block text-xs font-bold text-neutral-500 mb-1">{t('widget.finance.cost')}</label>
              <input id="financeformulaswidget-input-1" type="number" value={depInput.cost} onChange={e => setDepInput({...depInput, cost: Number(e.target.value)})} className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm" />
            </div>
            <div>
              <label htmlFor="financeformulaswidget-input-2" className="block text-xs font-bold text-neutral-500 mb-1">{t('widget.finance.salvage')}</label>
              <input id="financeformulaswidget-input-2" type="number" value={depInput.salvage} onChange={e => setDepInput({...depInput, salvage: Number(e.target.value)})} className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="financeformulaswidget-input-3" className="block text-xs font-bold text-neutral-500 mb-1">{t('widget.finance.life')}</label>
              <input id="financeformulaswidget-input-3" type="number" value={depInput.life} onChange={e => setDepInput({...depInput, life: Number(e.target.value)})} className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm" />
            </div>
            <div>
              <label htmlFor="financeformulaswidget-input-4" className="block text-xs font-bold text-neutral-500 mb-1">{t('widget.finance.currentYear')}</label>
              <input id="financeformulaswidget-input-4" type="number" value={depInput.currentYear} onChange={e => setDepInput({...depInput, currentYear: Number(e.target.value)})} className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm" />
            </div>
          </div>
        </div>
        
        <div className="grid grid-cols-2 gap-4">
          <div className="p-4 bg-neutral-50 dark:bg-neutral-800 rounded-2xl">
            <p className="text-xs font-bold text-neutral-500">{t('widget.finance.straightLine')}</p>
            <p className="text-xl font-black text-neutral-900 dark:text-white mt-1">{formatCurrency(straightLine)}</p>
          </div>
          <div className="p-4 bg-neutral-50 dark:bg-neutral-800 rounded-2xl">
            <p className="text-xs font-bold text-neutral-500">{t('widget.finance.declining')}</p>
            <p className="text-xl font-black text-neutral-900 dark:text-white mt-1">{formatCurrency(declining)}</p>
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-sm">
        <div className="flex items-center gap-3 mb-6">
          <div className="p-3 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 rounded-xl">
            <DollarSign className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-extrabold text-neutral-900 dark:text-white">{t('widget.finance.liqTitle')}</h2>
            <p className="text-xs text-neutral-500 mt-1">{t('widget.finance.liqDesc')}</p>
          </div>
        </div>
        
        <div className="space-y-4 mb-6">
          <div>
            <label htmlFor="financeformulaswidget-input-5" className="block text-xs font-bold text-neutral-500 mb-1">{t('widget.finance.bankBalance')}</label>
            <input id="financeformulaswidget-input-5" type="number" value={liqInput.bankBalance} onChange={e => setLiqInput({...liqInput, bankBalance: Number(e.target.value)})} className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm" />
          </div>
          <div>
            <label htmlFor="financeformulaswidget-input-6" className="block text-xs font-bold text-neutral-500 mb-1">{t('widget.finance.dailyExpense')}</label>
            <input id="financeformulaswidget-input-6" type="number" value={liqInput.dailyExpense} onChange={e => setLiqInput({...liqInput, dailyExpense: Number(e.target.value)})} className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm" />
          </div>
        </div>
        
        <div className="p-5 bg-emerald-50 dark:bg-emerald-950 border border-emerald-200 dark:border-emerald-900 rounded-2xl">
          <p className="text-sm font-bold text-emerald-700 dark:text-emerald-400">{t('widget.finance.expectedLiq')}</p>
          <p className="text-3xl font-black text-emerald-700 dark:text-emerald-300 mt-2 font-mono">{formatCurrency(liquidity)}</p>
        </div>
      </div>
    </div>
  );
}
