"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { ChevronDown, ChevronUp } from "lucide-react";
import { PolicyType } from "@/components/PolicyModal";
import { useLanguage } from "@/contexts/LanguageContext";

interface RegisterTermsSectionProps {
  agreeTerms: boolean;
  setAgreeTerms: (val: boolean) => void;
  agreePrivacy: boolean;
  setAgreePrivacy: (val: boolean) => void;
  agreeDpa?: boolean;
  setAgreeDpa?: (val: boolean) => void;
  agreeMarketing: boolean;
  setAgreeMarketing: (val: boolean) => void;
  onOpenPolicyModal: (type: PolicyType) => void;
}

export default function RegisterTermsSection({
  agreeTerms,
  setAgreeTerms,
  agreePrivacy,
  setAgreePrivacy,
  agreeDpa,
  setAgreeDpa,
  agreeMarketing,
  setAgreeMarketing,
  onOpenPolicyModal,
}: RegisterTermsSectionProps) {
  const { t } = useLanguage();
  const params = useParams();
  const lang = (params?.lang as string) || "ko";
  const [isTermsExpanded, setIsTermsExpanded] = useState(false);

  const handleToggleAll = (checked: boolean) => {
    setAgreeTerms(checked);
    setAgreePrivacy(checked);
    if (setAgreeDpa) setAgreeDpa(checked);
    setAgreeMarketing(checked);
  };

  return (
    <div className="mt-6 border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden bg-white dark:bg-neutral-950">
      <div 
        className="flex items-center justify-between p-4 cursor-pointer hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors"
      >
        <label 
          className="flex items-center gap-3 cursor-pointer flex-1"
          onClick={(e) => e.stopPropagation()}
        >
          <input 
            type="checkbox"
            checked={agreeTerms && agreePrivacy && (setAgreeDpa ? !!agreeDpa : true) && agreeMarketing}
            onChange={(e) => handleToggleAll(e.target.checked)}
            className="w-5 h-5 rounded border-neutral-300 text-blue-600 focus:ring-blue-500"
          />
          <span className="font-semibold text-neutral-800 dark:text-neutral-200">
            {t('모두 동의합니다.')}
          </span>
        </label>
        <button type="button" aria-label={t('auth.showTerms')} aria-expanded={isTermsExpanded}
          onClick={() => setIsTermsExpanded(!isTermsExpanded)} className="p-3 rounded hover:bg-neutral-100 focus-visible:ring-2">
          {isTermsExpanded ? <ChevronUp aria-hidden="true" className="w-5 h-5" /> : <ChevronDown aria-hidden="true" className="w-5 h-5" />}
        </button>
      </div>
      
      {isTermsExpanded && (
        <div className="p-4 bg-neutral-50 dark:bg-neutral-900/50 border-t border-neutral-200 dark:border-neutral-800 space-y-3">
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-3 cursor-pointer flex-1">
              <input 
                type="checkbox"
                checked={agreeTerms}
                onChange={(e) => setAgreeTerms(e.target.checked)}
                className="w-4 h-4 rounded border-neutral-300 text-blue-600 focus:ring-blue-500"
              />
              <span className="text-sm text-neutral-600 dark:text-neutral-400">
                {t('(필수) 서비스 이용약관 동의')}
              </span>
            </label>
            <a 
              href={`/${lang}/terms`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-medium"
            >
              {t('전문보기')}
            </a>
          </div>
          
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-3 cursor-pointer flex-1">
              <input 
                type="checkbox"
                checked={agreePrivacy}
                onChange={(e) => setAgreePrivacy(e.target.checked)}
                className="w-4 h-4 rounded border-neutral-300 text-blue-600 focus:ring-blue-500"
              />
              <span className="text-sm text-neutral-600 dark:text-neutral-400">
                {t('(필수) 개인정보 수집 및 이용 동의')}
              </span>
            </label>
            <button 
              type="button" 
              onClick={() => onOpenPolicyModal('privacy')}
              className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-medium"
            >
              {t('전문보기')}
            </button>
          </div>

          {setAgreeDpa && (
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-3 cursor-pointer flex-1">
                <input 
                  type="checkbox"
                  checked={agreeDpa}
                  onChange={(e) => setAgreeDpa(e.target.checked)}
                  className="w-4 h-4 rounded border-neutral-300 text-blue-600 focus:ring-blue-500"
                />
                <span className="text-sm text-neutral-600 dark:text-neutral-400">
                  {t('(필수) 개인정보 처리위탁 약정 동의')}
                </span>
              </label>
              <button 
                type="button" 
                onClick={() => onOpenPolicyModal('dpa')}
                className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-medium"
              >
                {t('전문보기')}
              </button>
            </div>
          )}

          <div className="flex items-center justify-between">
            <label className="flex items-center gap-3 cursor-pointer flex-1">
              <input 
                type="checkbox"
                checked={agreeMarketing}
                onChange={(e) => setAgreeMarketing(e.target.checked)}
                className="w-4 h-4 rounded border-neutral-300 text-blue-600 focus:ring-blue-500"
              />
              <span className="text-sm text-neutral-600 dark:text-neutral-400">
                {t('(선택) 광고성 정보 수신 동의')}
              </span>
            </label>
            <button 
              type="button" 
              onClick={() => onOpenPolicyModal('marketing')}
              className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-medium"
            >
              {t('전문보기')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
