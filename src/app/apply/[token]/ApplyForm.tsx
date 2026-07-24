'use client';

import React, { useState } from 'react';
import { Upload, CheckCircle } from 'lucide-react';

interface Question {
  id: string;
  type: 'text' | 'longtext' | 'multiple_choice';
  question: string;
  isRequired: boolean;
}

interface ApplyFormProps {
  companyCode: string;
  jobId: string;
  questions: Question[];
}

export default function ApplyForm({ companyCode, jobId, questions }: ApplyFormProps) {
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    
    try {
      const fd = new FormData(e.target as HTMLFormElement);
      fd.append('companyCode', companyCode);
      fd.append('jobId', jobId);

      // Collect custom answers
      const customAnswers: Record<string, string> = {};
      questions.forEach(q => {
        const val = fd.get(`custom_${q.id}`);
        if (val) {
          customAnswers[q.question] = val.toString();
        }
      });
      fd.append('customAnswers', JSON.stringify(customAnswers));

      const res = await fetch('/api/apply', {
        method: 'POST',
        body: fd
      });

      if (!res.ok) throw new Error('Failed to submit');
      setSubmitted(true);
    } catch (err) {
      alert('지원서 제출에 실패했습니다. 다시 시도해주세요.');
      console.error(err);
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="text-center py-12">
        <div className="w-16 h-16 bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-500 rounded-full flex items-center justify-center mx-auto mb-4">
          <CheckCircle className="w-8 h-8" />
        </div>
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">지원서 접수 완료</h2>
        <p className="text-gray-500">지원해주셔서 감사합니다. 결과는 개별 안내될 예정입니다.</p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* 기본 정보 */}
      <div className="space-y-4">
        <div>
          <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">이름 *</label>
          <input type="text" name="name" required className="w-full bg-gray-50 dark:bg-neutral-900 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2" />
        </div>
        <div>
          <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">이메일 *</label>
          <input type="email" name="email" required className="w-full bg-gray-50 dark:bg-neutral-900 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2" />
        </div>
        <div>
          <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">연락처 *</label>
          <input type="tel" name="phone" required className="w-full bg-gray-50 dark:bg-neutral-900 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2" placeholder="010-0000-0000" />
        </div>
      </div>

      <hr className="border-gray-200 dark:border-neutral-700" />

      {/* 템플릿(커스텀) 질문 영역 */}
      {questions && questions.length > 0 && (
        <div className="space-y-4">
          <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-4">추가 질문</h3>
          {questions.map((q) => (
            <div key={q.id}>
              <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">
                {q.question} {q.isRequired && '*'}
              </label>
              {q.type === 'longtext' ? (
                <textarea 
                  name={`custom_${q.id}`} 
                  required={q.isRequired} 
                  rows={4}
                  className="w-full bg-gray-50 dark:bg-neutral-900 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2"
                />
              ) : (
                <input 
                  type="text" 
                  name={`custom_${q.id}`} 
                  required={q.isRequired}
                  className="w-full bg-gray-50 dark:bg-neutral-900 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2" 
                />
              )}
            </div>
          ))}
          <hr className="border-gray-200 dark:border-neutral-700 mt-6" />
        </div>
      )}

      {/* 이력서 첨부 */}
      <div>
        <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">이력서 첨부 (PDF) *</label>
        <div className="border-2 border-dashed border-gray-300 dark:border-neutral-700 rounded-xl p-8 text-center bg-gray-50 dark:bg-neutral-900/50 hover:bg-gray-100 dark:hover:bg-neutral-900 transition-colors">
          <input type="file" name="resume" accept=".pdf" required className="hidden" id="resume-upload" />
          <label htmlFor="resume-upload" className="cursor-pointer flex flex-col items-center">
            <Upload className="w-8 h-8 text-gray-400 mb-2" />
            <span className="text-sm text-gray-600 dark:text-gray-400">클릭하여 이력서 파일(PDF)을 업로드하세요</span>
          </label>
        </div>
      </div>

      <button 
        type="submit" 
        disabled={submitting}
        className="w-full bg-indigo-600 text-white font-bold py-3 px-4 rounded-xl hover:bg-indigo-700 transition-colors disabled:opacity-50"
      >
        {submitting ? '제출 중...' : '지원하기'}
      </button>
    </form>
  );
}
