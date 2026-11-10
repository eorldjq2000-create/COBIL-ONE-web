'use client';

import React, { useState } from 'react';
import { Upload, CheckCircle } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { toast } from 'sonner';

interface Question {
  id: string;
  type: 'text' | 'longtext' | 'multiple_choice';
  question: string;
  isRequired: boolean;
}

interface ApplyFormProps {
  company_code: string;
  jobId: string;
  questions: Question[];
  token?: string;
}

export default function ApplyForm({ company_code, jobId, questions, token }: ApplyFormProps) {
  const { t } = useLanguage();
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const publicToken = token || jobId;
      const formEl = e.target as HTMLFormElement;
      const fd = new FormData(formEl);
      const name = String(fd.get('name') || '').trim();
      const email = String(fd.get('email') || '').trim();
      let fileId = crypto.randomUUID();
      const resumeInput = formEl.elements.namedItem('resume') as HTMLInputElement | null;
      const resumeFile = resumeInput?.files?.[0];

      if (resumeFile) {
        const arrayBuffer = await resumeFile.arrayBuffer();
        const hashBuffer = await crypto.subtle.digest('SHA-256', arrayBuffer);
        const sha256 = Array.from(new Uint8Array(hashBuffer)).map((b) => b.toString(16).padStart(2, '0')).join('');
        const mimeType = (resumeFile.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' || resumeFile.name.endsWith('.docx'))
          ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
          : 'application/pdf';

        const intentRes = await fetch(`/api/v2/recruiting/public/${publicToken}/upload-intent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-company-id': company_code },
          body: JSON.stringify({ mime_type: mimeType, size_bytes: resumeFile.size, sha256 }),
        });

        if (intentRes.ok) {
          const intentData = await intentRes.json();
          if (intentData.file_id) fileId = intentData.file_id;
          if (intentData.upload_url) {
            await fetch(intentData.upload_url, { method: 'PUT', body: resumeFile, headers: { 'Content-Type': mimeType } });
          }
        }
      }

      const res = await fetch(`/api/v2/recruiting/public/${publicToken}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-company-id': company_code },
        body: JSON.stringify({
          company_code: company_code || 'COMP_A',
          name,
          email,
          file_id: fileId,
          consent: { accepted: true, privacy_notice_version: 'v1' },
        }),
      });

      if (!res.ok) throw new Error('Failed to submit');
      setSubmitted(true);
    } catch (err) {
      toast.error(t('지원서 제출에 실패했습니다. 다시 시도해주세요.'));
      console.error(err);
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="text-center py-12">
        <CheckCircle className="w-16 h-16 text-emerald-500 mx-auto mb-4" />
        <h3 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">{t('지원 완료')}</h3>
        <p className="text-gray-500">{t('성공적으로 이력서가 접수되었습니다.')}</p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="space-y-4 border-b border-gray-200 dark:border-neutral-700 pb-6">
        <h3 className="text-lg font-bold text-gray-900 dark:text-white">{t('기본 정보')}</h3>
        <div>
          <label htmlFor="applyform-name-1" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('이름')} *</label>
          <input id="applyform-name-1" type="text" name="name" required className="w-full bg-gray-50 dark:bg-neutral-900 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2" />
        </div>
        <div>
          <label htmlFor="applyform-email-2" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('이메일')} *</label>
          <input id="applyform-email-2" type="email" name="email" required className="w-full bg-gray-50 dark:bg-neutral-900 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2" />
        </div>
        <div>
          <label htmlFor="applyform-phone-3" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('연락처')} *</label>
          <input id="applyform-phone-3" type="tel" name="phone" required className="w-full bg-gray-50 dark:bg-neutral-900 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2" placeholder="010-0000-0000" />
        </div>
      </div>

      {questions.length > 0 && (
        <div className="space-y-4 border-b border-gray-200 dark:border-neutral-700 pb-6">
          <h3 className="text-lg font-bold text-gray-900 dark:text-white">{t('추가 질문')}</h3>
          {questions.map((q) => (
            <div key={q.id}>
              <label htmlFor={`applyform-custom-${q.id}`} className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                {q.question} {q.isRequired && '*'}
              </label>
              {q.type === 'longtext' ? (
                <textarea id={`applyform-custom-${q.id}`} name={`custom_${q.id}`} required={q.isRequired} rows={4} className="w-full bg-gray-50 dark:bg-neutral-900 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2" />
              ) : (
                <input id={`applyform-custom-${q.id}`} type="text" name={`custom_${q.id}`} required={q.isRequired} className="w-full bg-gray-50 dark:bg-neutral-900 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2" />
              )}
            </div>
          ))}
        </div>
      )}

      <div className="space-y-4 border-b border-gray-200 dark:border-neutral-700 pb-6">
        <h3 className="text-lg font-bold text-gray-900 dark:text-white">{t('이력서 첨부')}</h3>
        <div className="border-2 border-dashed border-gray-300 dark:border-neutral-700 rounded-xl p-8 text-center bg-gray-50 hover:bg-gray-100 dark:bg-neutral-900 dark:hover:bg-neutral-800 transition-colors">
          <Upload className="w-8 h-8 text-indigo-500 mx-auto mb-3" />
          <label className="cursor-pointer text-indigo-600 dark:text-indigo-400 font-bold hover:underline">
            <span>{t('PDF 파일 선택')}</span>
            <input type="file" name="resume" accept=".pdf" required className="hidden" />
          </label>
          <p className="text-xs text-gray-500 mt-2">{t('최대 10MB')}</p>
        </div>
      </div>

      <div className="space-y-4 pb-6">
        <h3 className="text-lg font-bold text-gray-900 dark:text-white">{t('개인정보 수집 동의')}</h3>
        <label className="flex items-start gap-3 cursor-pointer p-4 bg-gray-50 dark:bg-neutral-900 rounded-lg border border-gray-200 dark:border-neutral-700">
          <input type="checkbox" name="talentPoolConsent" value="true" className="mt-1 w-4 h-4 text-indigo-600 rounded border-gray-300" />
          <span className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed">
            <strong>{t('[선택] 인재풀(Talent Pool) 등록 동의')}</strong><br />
            {t('불합격 시 이력서를 즉시 파기하지 않고, 향후 적합한 포지션 제안을 위해 최대 3년간 보관하는 것에 동의합니다.')}
          </span>
        </label>
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="w-full py-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl font-bold text-lg shadow-lg transition-colors"
      >
        {submitting ? t('제출 중...') : t('지원서 최종 제출')}
      </button>
    </form>
  );
}
