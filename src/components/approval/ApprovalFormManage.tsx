"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { FileText, Plus, FileSignature, Coffee, Plane, Wallet } from 'lucide-react';

const FORMS_DATA = [
  { id: 'leave', title: '휴가신청서', icon: Plane, desc: '연차, 반차, 특별휴가 등 근태 관련 신청 기안서', active: true },
  { id: 'expense', title: '지출결의서', icon: Wallet, desc: '개인경비, 법인카드 청구 및 품의서', active: true },
  { id: 'general', title: '일반기안서', icon: FileText, desc: '자유 양식의 다목적 업무 상신서', active: true },
  { id: 'contract', title: '계약품의서', icon: FileSignature, desc: '외부 업체 계약 체결 전 사전 승인 요청', active: false }
];

export default function ApprovalFormManage() {
  const { t } = useLanguage();
  const [previewForm, setPreviewForm] = React.useState<any>(null);

  return (
    <div className="flex-1 min-w-0 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm flex flex-col h-fit">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-lg font-extrabold text-gray-900 dark:text-white flex items-center gap-2">
            <SettingsIcon className="w-5 h-5 text-indigo-500" />
            {t('결재 양식 템플릿 관리')}
          </h2>
          <p className="text-xs text-gray-500 mt-1">{t('회사에서 사용할 결재 양식을 켜고 끄거나 기본 결재선을 지정합니다.')}</p>
        </div>
        <button className="px-3 py-2 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-900/30 dark:text-indigo-400 font-bold rounded-lg text-xs transition flex items-center gap-1.5">
          <Plus className="w-4 h-4" /> {t('새 양식 만들기')}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {FORMS_DATA.map(form => {
          const Icon = form.icon;
          return (
            <div key={form.id} className="p-4 border border-gray-200 dark:border-neutral-800 rounded-xl hover:border-indigo-300 transition-colors group">
              <div className="flex justify-between items-start mb-3">
                <div className="p-2.5 bg-gray-50 dark:bg-neutral-850 text-gray-600 dark:text-gray-300 rounded-lg">
                  <Icon className="w-5 h-5" />
                </div>
                <div className="flex items-center gap-2">
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${form.active ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' : 'bg-gray-100 text-gray-500 dark:bg-neutral-800'}`}>
                    {form.active ? t('사용 중') : t('비활성')}
                  </span>
                </div>
              </div>
              <h3 className="font-bold text-gray-900 dark:text-white mb-1">{t(form.title)}</h3>
              <p className="text-xs text-gray-500 line-clamp-2 min-h-[32px]">{t(form.desc)}</p>
              
              <div className="mt-4 pt-4 border-t border-gray-100 dark:border-neutral-800 flex justify-between">
                <button onClick={() => setPreviewForm(form)} className="text-xs font-bold text-gray-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition">
                  {t('미리보기')}
                </button>
                <button className="text-xs font-bold text-gray-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition">
                  {t('결재선 편집')}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {previewForm && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 animate-in fade-in">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-lg border border-gray-200 dark:border-neutral-800 overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b dark:border-neutral-850">
              <h3 className="font-extrabold text-base text-gray-900 dark:text-white">
                {t(previewForm.title)} {t('미리보기')}
              </h3>
              <button 
                onClick={() => setPreviewForm(null)} 
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs text-gray-500">{t('이 양식을 사용하여 결재를 기안할 때 보여지는 화면의 예시입니다.')}</p>
              <div className="h-48 bg-gray-50 dark:bg-neutral-800 rounded-lg border border-dashed border-gray-300 dark:border-neutral-700 flex items-center justify-center">
                <span className="text-sm text-gray-400 font-bold">{t('결재 양식 에디터 또는 입력 폼 영역')}</span>
              </div>
            </div>
            <div className="p-4 border-t border-gray-200 dark:border-neutral-800 flex justify-end">
              <button 
                onClick={() => setPreviewForm(null)}
                className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 dark:bg-neutral-800 dark:hover:bg-neutral-700 dark:text-gray-300 rounded-lg text-xs font-bold transition"
              >
                {t('닫기')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SettingsIcon(props: any) {
  return (
    <svg {...props} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>
    </svg>
  )
}
