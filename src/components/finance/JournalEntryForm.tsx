"use client";
import React, { useState, useEffect } from 'react';
import { ScanText, Loader2 } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";
import { useJournalEntryForm } from '@/hooks/useJournalEntryForm';
import { useAuth } from '@/contexts/AuthContext';
import PermissionGuard from '@/components/PermissionGuard';
import { JournalTemplateMenu } from './journal/JournalTemplateMenu';

interface JournalEntryFormProps {
  onSuccess: () => void;
  onCancel: () => void;
  ocrFile?: File | null;
  initialData?: any;
}

export default function JournalEntryForm({ onSuccess, onCancel, ocrFile, initialData }: JournalEntryFormProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const { state, actions, refs } = useJournalEntryForm(onSuccess, ocrFile, initialData);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (ocrFile) {
      const url = URL.createObjectURL(ocrFile);
      setPreviewUrl(url);
      return () => URL.revokeObjectURL(url);
    }
  }, [ocrFile]);

  if (state.isInitializing) {
    return <div className="p-8 text-center text-gray-500">{t('회계 기초 정보를 불러오는 중입니다...')}</div>;
  }

  return (
    <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-xl border border-gray-200 dark:border-neutral-800 p-6 max-w-6xl mx-auto flex flex-col lg:flex-row gap-6">
      
      {/* OCR 이미지 미리보기 영역 */}
      {previewUrl && (
        <div className="w-full lg:w-1/3 flex flex-col gap-4 border-r border-gray-100 dark:border-neutral-800 pr-0 lg:pr-6">
          <h3 className="font-bold text-gray-800 dark:text-gray-200 text-sm">{t('영수증 원본')}</h3>
          <div className="relative w-full h-[400px] lg:h-[600px] bg-gray-50 dark:bg-neutral-800 rounded-lg overflow-hidden border border-gray-200 dark:border-neutral-700">
            <img src={previewUrl} alt="Receipt preview" className="w-full h-full object-contain" />
          </div>
          
          {/* [Phase 13.0] 영수증 원본 보관 선택 UI */}
          <div className="p-4 bg-gray-50 dark:bg-neutral-800/50 rounded-xl border border-gray-200 dark:border-neutral-700 mt-2">
            <label htmlFor="journalentryform-6-100-b-actions-setisreceiptstored-e-target-checked-1" className="flex items-center cursor-pointer justify-between">
              <div className="flex flex-col">
                <span className="text-sm font-bold text-gray-900 dark:text-white">원본 증빙 6개월 보관</span>
                <span className="text-xs text-gray-500 dark:text-gray-400 mt-1">100코인 과금 (옵션 B)</span>
              </div>
              <div className="relative">
                <input 
                  type="checkbox" 
                  className="sr-only" 
                  checked={state.isReceiptStored}
                  onChange={(e) => actions.setIsReceiptStored(e.target.checked)}
                />
                <div className={`block w-10 h-6 rounded-full transition-colors ${state.isReceiptStored ? 'bg-indigo-600' : 'bg-gray-300 dark:bg-gray-600'}`}></div>
                <div className={`dot absolute left-1 top-1 bg-white w-4 h-4 rounded-full transition-transform ${state.isReceiptStored ? 'transform translate-x-4' : ''}`}></div>
              </div>
            </label>
            {!state.isReceiptStored && (
              <p className="mt-3 text-xs text-red-500 dark:text-red-400 bg-red-50 dark:bg-red-900/20 p-2 rounded-lg">
                💡 옵션 A 선택됨: 원본 이미지는 폐기되며 추출된 텍스트만 0코인으로 등록됩니다.
              </p>
            )}
          </div>
        </div>
      )}

      <div className={`w-full ${previewUrl ? 'lg:w-2/3' : ''}`}>
        <div className="flex justify-between items-center mb-6 border-b border-gray-100 dark:border-neutral-800 pb-4">
          <h2 className="text-xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
            {t('간편 전표 입력')}<span className="text-xs font-normal px-2 py-1 bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 rounded-full">{t('단식부기 지원')}</span>
          </h2>
          <JournalTemplateMenu
            onApplyTemplate={actions.applyTemplate}
            currentLines={actions.getCurrentTemplateLines()}
          />
        </div>

        <form onSubmit={actions.handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="col-span-1">
              <label htmlFor="journalentryform-6-100-b-actions-setisreceiptstored-e-target-checked-1" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('발생일자')}</label>
              <input id="journalentryform-6-100-b-actions-setisreceiptstored-e-target-checked-1" 
                type="date" required value={state.date} onChange={(e) => actions.setDate(e.target.value)}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-indigo-500 bg-transparent transition-colors border-gray-300 dark:border-neutral-700" />
            </div>

            <div className="col-span-1">
              <label htmlFor="journalentryform-actions-settype-in-classname-actions-settype-out-classname-2" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('거래유형')}</label>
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
              <label htmlFor="journalentryform-actions-settype-in-classname-actions-settype-out-classname-2" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('결제수단 (계좌/카드 등)')}</label>
              <select id="journalentryform-actions-settype-in-classname-actions-settype-out-classname-2"
                value={state.paymentMethod} onChange={(e) => actions.setPaymentMethod(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-indigo-500 bg-transparent"
              >
                {state.accounts.filter(a => a.code.startsWith('10')).map(acc => (
                  <option key={`pay_${acc.id}`} value={acc.code}>{acc.name}</option>
                ))}
              </select>
            </div>

            <div className="col-span-1 lg:col-span-2">
              <label htmlFor="journalentryform-select-3" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('분류 (계정과목)')}</label>
              <select id="journalentryform-select-3"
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
              <label htmlFor="journalentryform-0-4" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('금액 (원)')}</label>
              <input id="journalentryform-0-4" 
                type="number" required min="1" placeholder="0"
                value={state.amount} onChange={(e) => actions.setAmount(Number(e.target.value))}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-indigo-500 font-bold text-right text-lg transition-colors border-gray-300 dark:border-neutral-700" />
            </div>

            <div className="col-span-1 lg:col-span-2">
              <label htmlFor="journalentryform-select-5" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('거래처 (Client)')}</label>
              <select id="journalentryform-select-5"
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
              <label htmlFor="journalentryform-select-6" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('프로젝트 (Project)')}</label>
              <select id="journalentryform-select-6"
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
              <label htmlFor="journalentryform-input-7" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('적요 / 상세 내용')}</label>
              <input id="journalentryform-input-7" 
                type="text" required placeholder={t('무엇에 대한 입출금인가요?')}
                value={state.description} onChange={(e) => actions.setDescription(e.target.value)}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-indigo-500 transition-colors border-gray-300 dark:border-neutral-700" />
            </div>
          </div>

          <div className="flex gap-3 justify-end pt-6 border-t border-gray-100 dark:border-neutral-800">
            <button type="button" onClick={onCancel} className="px-6 py-2 border border-gray-300 dark:border-neutral-700 text-gray-700 dark:text-gray-300 font-medium rounded-lg hover:bg-gray-50 dark:hover:bg-neutral-800">
              {t('취소')}</button>
            <PermissionGuard permissionKey="canWriteFinance">
              <button type="submit" disabled={state.isLoading} className="px-6 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-medium rounded-lg disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2">
                {state.isLoading ? '저장 중...' : (ocrFile ? '검수 완료 및 등록' : '전표 발행하기')}
              </button>
            </PermissionGuard>
          </div>
        </form>
      </div>
    </div>
  );
}
