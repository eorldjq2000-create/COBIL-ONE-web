'use client';

import React, { useState, useRef, useEffect } from 'react';
import { CheckCircle } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { PhotoUploadSection } from './components/PhotoUploadSection';
import { ResumeUploadSection } from './components/ResumeUploadSection';
import { CustomQuestionsSection, Question } from './components/CustomQuestionsSection';
import { PrivacyAgreementSection } from './components/PrivacyAgreementSection';
import { useApplySubmission } from './useApplySubmission';

export type { Question };

interface ApplyFormProps {
  // eslint-disable-next-line no-restricted-syntax -- 상위 컴포넌트 Props 호환
  companyCode?: string;
  company_code?: string;
  jobId?: string;
  questions?: Question[];
  token?: string;
}

export default function ApplyForm({
  // eslint-disable-next-line no-restricted-syntax -- 상위 컴포넌트 Props 호환
  companyCode: rawCompanyCode,
  company_code: rawCompany_code,
  jobId = '',
  questions = [],
  token = '',
}: ApplyFormProps) {
  const { t } = useLanguage();
  const company_code = rawCompany_code || rawCompanyCode || '';

  const [privacyAgreed, setPrivacyAgreed] = useState(false);
  const [talentPoolAgreed, setTalentPoolAgreed] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [isPhotoDragging, setIsPhotoDragging] = useState(false);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (token) {
      fetch(`/api/v2/recruiting/public/${token}`, {
        headers: company_code ? { 'x-company-id': company_code } : undefined,
      }).catch(() => undefined);
    }
  }, [token, company_code]);

  const { submitting, submitted, handleSubmit } = useApplySubmission({
    token,
    company_code,
    jobId,
    questions,
    privacyAgreed,
    talentPoolAgreed,
    resumeFile,
    photoFile,
  });

  if (submitted) {
    return (
      <div className="text-center py-12">
        <div className="w-16 h-16 bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-500 rounded-full flex items-center justify-center mx-auto mb-4">
          <CheckCircle className="w-8 h-8" />
        </div>
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">{t('지원서 접수 완료')}</h2>
        <p className="text-gray-500">{t('지원해주셔서 감사합니다. 결과는 개별 안내될 예정입니다.')}</p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="space-y-4">
        <div>
          <label htmlFor="applyform-name-1" className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">
            {t('이름')} *
          </label>
          <input
            id="applyform-name-1"
            type="text"
            name="name"
            required
            className="w-full bg-gray-50 dark:bg-neutral-900 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2"
          />
        </div>
        <div>
          <label htmlFor="applyform-email-2" className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">
            {t('이메일')} *
          </label>
          <input
            id="applyform-email-2"
            type="email"
            name="email"
            required
            className="w-full bg-gray-50 dark:bg-neutral-900 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2"
          />
        </div>
        <div>
          <label htmlFor="applyform-phone-3" className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">
            {t('연락처')} *
          </label>
          <input
            id="applyform-phone-3"
            type="tel"
            name="phone"
            required
            className="w-full bg-gray-50 dark:bg-neutral-900 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2"
            placeholder="010-0000-0000"
          />
        </div>
      </div>

      <hr className="border-gray-200 dark:border-neutral-700" />

      <CustomQuestionsSection questions={questions} />

      <PhotoUploadSection
        photoFile={photoFile}
        photoPreview={photoPreview}
        isPhotoDragging={isPhotoDragging}
        setIsPhotoDragging={setIsPhotoDragging}
        setPhotoFile={setPhotoFile}
        setPhotoPreview={setPhotoPreview}
      />

      <ResumeUploadSection
        resumeFile={resumeFile}
        isDragging={isDragging}
        fileInputRef={fileInputRef as any}
        setIsDragging={setIsDragging}
        setResumeFile={setResumeFile}
      />

      <PrivacyAgreementSection
        privacyAgreed={privacyAgreed}
        talentPoolAgreed={talentPoolAgreed}
        setPrivacyAgreed={setPrivacyAgreed}
        setTalentPoolAgreed={setTalentPoolAgreed}
      />

      <button
        type="submit"
        disabled={submitting || !resumeFile || !privacyAgreed}
        className="w-full bg-indigo-600 text-white font-bold py-3 px-4 rounded-xl hover:bg-indigo-700 transition-colors disabled:opacity-50"
      >
        {submitting ? t('제출 중...') : t('지원하기')}
      </button>
    </form>
  );
}
