'use client';

import React, { useState, useRef } from 'react';
import { Upload, CheckCircle, FileText, X } from 'lucide-react';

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
  
  const [isDragging, setIsDragging] = useState(false);
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const idempotencyKeyRef = useRef<string>('');

  // Generate idempotency key on mount
  React.useEffect(() => {
    idempotencyKeyRef.current = 'cand_' + Date.now() + Math.random().toString(36).substring(2, 7);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return; // double-click prevention
    if (!resumeFile) {
      alert('이력서 파일(PDF)을 첨부해주세요.');
      return;
    }
    
    if (resumeFile.size > 20 * 1024 * 1024) {
      alert('이력서 파일은 20MB 이하만 업로드 가능합니다.');
      return;
    }

    setSubmitting(true);
    
    try {
      const idempotencyKey = idempotencyKeyRef.current;
      
      // 1. Get signed URL for direct upload
      const urlRes = await fetch('/api/apply/upload-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: resumeFile.name,
          contentType: resumeFile.type,
          companyCode,
          jobId,
          idempotencyKey
        })
      });

      if (!urlRes.ok) {
        const errorData = await urlRes.text();
        throw new Error('Upload URL generation failed: ' + errorData);
      }

      const { uploadUrl, readUrl, candidateId } = await urlRes.json();

      // 2. Upload file directly to GCP bucket
      const uploadRes = await fetch(uploadUrl, {
        method: 'PUT',
        body: resumeFile,
        headers: {
          'Content-Type': resumeFile.type
        }
      });

      if (!uploadRes.ok) {
        throw new Error('Failed to upload file to storage');
      }

      // 3. Submit application data
      const fd = new FormData(e.target as HTMLFormElement);
      fd.append('companyCode', companyCode);
      fd.append('jobId', jobId);
      fd.append('resumeUrl', readUrl);
      fd.append('candidateId', candidateId);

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

      if (!res.ok) {
        const errorData = await res.text();
        throw new Error(errorData);
      }
      setSubmitted(true);
    } catch (err: any) {
      alert(`지원서 제출에 실패했습니다: ${err.message}`);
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
        
        {!resumeFile ? (
          <div 
            className={`border-2 border-dashed rounded-xl p-8 text-center transition-colors ${isDragging ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/20' : 'border-gray-300 dark:border-neutral-700 bg-gray-50 dark:bg-neutral-900/50 hover:bg-gray-100 dark:hover:bg-neutral-900'}`}
            onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                const file = e.dataTransfer.files[0];
                if (file.type === 'application/pdf' || file.name.endsWith('.pdf')) {
                  setResumeFile(file);
                } else {
                  alert('PDF 파일만 업로드 가능합니다.');
                }
              }
            }}
          >
            <input 
              type="file" 
              name="resume_dummy" 
              accept=".pdf" 
              className="hidden" 
              id="resume-upload" 
              ref={fileInputRef}
              onChange={(e) => {
                if (e.target.files && e.target.files[0]) {
                  setResumeFile(e.target.files[0]);
                }
              }}
            />
            <label htmlFor="resume-upload" className="cursor-pointer flex flex-col items-center w-full h-full">
              <Upload className={`w-8 h-8 mb-2 ${isDragging ? 'text-indigo-500' : 'text-gray-400'}`} />
              <span className={`text-sm font-semibold ${isDragging ? 'text-indigo-600' : 'text-gray-600 dark:text-gray-400'}`}>
                {isDragging ? '여기에 파일을 놓으세요' : '클릭하거나 파일을 드래그하여 업로드하세요 (PDF)'}
              </span>
            </label>
          </div>
        ) : (
          <div className="border border-gray-200 dark:border-neutral-700 rounded-xl p-4 flex items-center justify-between bg-white dark:bg-neutral-800">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-indigo-100 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 rounded-lg flex items-center justify-center">
                <FileText className="w-5 h-5" />
              </div>
              <div className="overflow-hidden">
                <p className="text-sm font-bold text-gray-900 dark:text-white truncate max-w-[200px] sm:max-w-[300px]">{resumeFile.name}</p>
                <p className="text-xs text-gray-500">{(resumeFile.size / 1024 / 1024).toFixed(2)} MB</p>
              </div>
            </div>
            <button 
              type="button" 
              onClick={() => setResumeFile(null)}
              className="p-2 text-gray-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/20 rounded-lg transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        )}
      </div>

      <button 
        type="submit" 
        disabled={submitting || !resumeFile}
        className="w-full bg-indigo-600 text-white font-bold py-3 px-4 rounded-xl hover:bg-indigo-700 transition-colors disabled:opacity-50"
      >
        {submitting ? '제출 중...' : '지원하기'}
      </button>
    </form>
  );
}
