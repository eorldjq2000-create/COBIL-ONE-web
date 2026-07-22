"use client";
import React from 'react';
import { ScanText, Loader2 } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";
import { useJournalEntryForm } from '@/hooks/useJournalEntryForm';

interface JournalEntryFormProps {
  onSuccess: () => void;
  onCancel: () => void;
}

export default function JournalEntryForm({ onSuccess, onCancel }: JournalEntryFormProps) {
  const { t } = useLanguage();
  const { state, actions, refs } = useJournalEntryForm(onSuccess);

  if (state.isInitializing) {
    return <div className="p-8 text-center text-gray-500">{t('회계 기초 정보를 불러오는 중입니다...')}</div>;
  }

  return (
    <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-xl border border-gray-200 dark:border-neutral-800 p-6 max-w-4xl mx-auto">
      <div className="flex justify-between items-center mb-6 border-b border-gray-100 dark:border-neutral-800 pb-4">
        <h2 className="text-xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
          {t('간편 전표 입력')}<span className="text-xs font-normal px-2 py-1 bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 rounded-full">{t('단식부기 지원')}</span>
        </h2>
        <div className="flex items-center gap-2">
          <input 
            type="file" 
            accept="image/*" 
            className="hidden" 
            ref={refs.fileInputRef} 
            onChange={actions.handleOcrUpload}
          />
          <button 
            type="button" 
            onClick={() => refs.fileInputRef.current?.click()}
            disabled={state.isProcessing}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 font-medium rounded-lg hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors disabled:opacity-50"
          >
            {state.isProcessing ? <Loader2 className="w-5 h-5 animate-spin" /> : <ScanText className="w-5 h-5" />}
            {state.isProcessing ? `${Math.round(state.ocrProgress)}%` : '영수증 스캔'}
          </button>
        </div>
      </div>

      <form onSubmit={actions.handleSubmit} className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="col-span-1">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('발생일자')}</label>
            <input 
              type="date" required value={state.date} onChange={(e) => { actions.setDate(e.target.value); actions.setIsOcrFilled(false); }}
              className={`w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-indigo-500 bg-transparent transition-colors ${state.isOcrFilled ? 'border-yellow-400 bg-yellow-50 dark:bg-yellow-900/20 ring-1 ring-yellow-400' : 'border-gray-300 dark:border-neutral-700'}`}
            />
          </div>

          <div className="col-span-1">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('거래유형')}</label>
            <div className="flex p-1 bg-gray-100 dark:bg-neutral-800 rounded-lg">
              <button
                type="button"
                onClick={() => actions.setType('IN')}
                className={`flex-1 py-1 text-sm font-medium rounded-md transition-colors ${state.type === 'IN' ? 'bg-white dark:bg-neutral-700 text-blue-600 dark:text-blue-400 shadow-sm' : 'text-gray-500'}`}
              >{t('입금(+)')}</button>
              <button
                type="button"
                onClick={() => actions.setType('OUT')}
                className={`flex-1 py-1 text-sm font-medium rounded-md transition-colors ${state.type === 'OUT' ? 'bg-white dark:bg-neutral-700 text-red-600 dark:text-red-400 shadow-sm' : 'text-gray-500'}`}
              >{t('출금(-)')}</button>
            </div>
          </div>

          <div className="col-span-2">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('결제수단 (계좌/카드 등)')}</label>
            <select
              value={state.paymentMethod} onChange={(e) => actions.setPaymentMethod(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-indigo-500 bg-transparent"
            >
              {state.accounts.filter(a => a.code.startsWith('10')).map(acc => (
                <option key={`pay_${acc.id}`} value={acc.code}>{acc.name}</option>
              ))}
            </select>
          </div>

          <div className="col-span-1 lg:col-span-2">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('분류 (계정과목)')}</label>
            <select
              required value={state.accountCode} onChange={(e) => actions.setAccountCode(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-indigo-500 bg-transparent"
            >
              <option value="">{t('분류 선택...')}</option>
              {state.accounts.filter(a => state.type === 'IN' ? (a.code.startsWith('4') || a.code.startsWith('2')) : (a.code.startsWith('5') || a.code.startsWith('8') || a.code.startsWith('2'))).map(acc => (
                <option key={acc.id} value={acc.code}>[{acc.code}] {acc.name}</option>
              ))}
              <option disabled>──────────</option>
              {state.accounts.map(acc => (
                <option key={`all_${acc.id}`} value={acc.code}>[{acc.code}] {acc.name}</option>
              ))}
            </select>
          </div>

          <div className="col-span-1 lg:col-span-2">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('금액 (원)')}</label>
            <input 
              type="number" required min="1" placeholder="0"
              value={state.amount} onChange={(e) => { actions.setAmount(Number(e.target.value)); actions.setIsOcrFilled(false); }}
              className={`w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-indigo-500 font-bold text-right text-lg transition-colors ${state.isOcrFilled ? 'border-yellow-400 bg-yellow-50 dark:bg-yellow-900/20 text-yellow-700 ring-1 ring-yellow-400' : 'border-gray-300 dark:border-neutral-700 bg-transparent text-indigo-600 dark:text-indigo-400'}`}
            />
          </div>

          <div className="col-span-1 lg:col-span-2">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('거래처 (Client)')}</label>
            <select
              value={state.clientId} onChange={(e) => actions.setClientId(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-indigo-500 bg-transparent"
            >
              <option value="">{t('거래처 없음')}</option>
              {state.clients.map(c => (
                <option key={c.id} value={c.id}>{c.client_name}</option>
              ))}
            </select>
          </div>

          <div className="col-span-1 lg:col-span-2">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('프로젝트 (Project)')}</label>
            <select
              value={state.projectId} onChange={(e) => actions.setProjectId(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-indigo-500 bg-transparent"
            >
              <option value="">{t('프로젝트 없음')}</option>
              {state.projects.map(p => (
                <option key={p.id} value={p.id}>{p.project_name}</option>
              ))}
            </select>
          </div>

          <div className="col-span-1 md:col-span-2 lg:col-span-4">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('적요 / 상세 내용')}</label>
            <input 
              type="text" required placeholder={t('무엇에 대한 입출금인가요?')}
              value={state.description} onChange={(e) => { actions.setDescription(e.target.value); actions.setIsOcrFilled(false); }}
              className={`w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-indigo-500 transition-colors ${state.isOcrFilled ? 'border-yellow-400 bg-yellow-50 dark:bg-yellow-900/20 ring-1 ring-yellow-400' : 'border-gray-300 dark:border-neutral-700 bg-transparent'}`}
            />
          </div>
        </div>

        <div className="flex gap-3 justify-end pt-6 border-t border-gray-100 dark:border-neutral-800">
          <button type="button" onClick={onCancel} className="px-6 py-2 border border-gray-300 dark:border-neutral-700 text-gray-700 dark:text-gray-300 font-medium rounded-lg hover:bg-gray-50 dark:hover:bg-neutral-800">
            {t('취소')}</button>
          <button type="submit" disabled={state.isLoading} className="px-6 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-medium rounded-lg disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2">
            {state.isLoading ? '저장 중...' : '전표 발행하기'}
          </button>
        </div>
      </form>
    </div>
  );
}
