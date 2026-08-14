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
  // eslint-disable-next-line no-restricted-syntax -- 상위 컴포넌트 Props 호환
  companyCode?: string;
  company_code?: string;
  jobId: string;
  questions: Question[];
}

// eslint-disable-next-line no-restricted-syntax -- 상위 컴포넌트 Props 호환
export default function ApplyForm({ companyCode: rawCompanyCode, company_code: rawCompany_code, jobId, questions }: ApplyFormProps) {
  const company_code = rawCompany_code || rawCompanyCode || '';
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  
  const [privacyAgreed, setPrivacyAgreed] = useState(false);
  const [talentPoolAgreed, setTalentPoolAgreed] = useState(false);

  const [isDragging, setIsDragging] = useState(false);
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [isPhotoDragging, setIsPhotoDragging] = useState(false);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const idempotencyKeyRef = useRef<string>('');

  // Generate idempotency key on mount
  React.useEffect(() => {
    idempotencyKeyRef.current = 'cand_' + Date.now() + Math.random().toString(36).substring(2, 7);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return; // double-click prevention
    if (!privacyAgreed) {
      alert('개인정보 수집 및 이용에 동의해야 지원할 수 있습니다.');
      return;
    }
    if (!resumeFile) {
      alert('이력서 파일(PDF)을 첨부해주세요.');
      return;
    }
    
    if (resumeFile.size > 20 * 1024 * 1024) {
      alert('이력서 파일은 20MB 이하만 업로드 가능합니다.');
      return;
    }
    if (photoFile && photoFile.size > 10 * 1024 * 1024) {
      alert('사진 파일은 10MB 이하만 업로드 가능합니다.');
      return;
    }

    setSubmitting(true);
    
    try {
      const idempotencyKey = idempotencyKeyRef.current;
      
      // 1. Get signed URLs for direct upload
      const payload: any = {
        resumeFileName: resumeFile.name,
        resumeContentType: resumeFile.type,
        // eslint-disable-next-line no-restricted-syntax -- API 요청 페이로드 기존 키 companyCode
        companyCode: company_code,
        jobId,
        idempotencyKey
      };

      if (photoFile) {
        payload.photoFileName = photoFile.name;
        payload.photoContentType = photoFile.type;
      }

      const urlRes = await fetch('/api/apply/upload-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (!urlRes.ok) {
        const errorData = await urlRes.text();
        throw new Error('Upload URL generation failed: ' + errorData);
      }

      const { resumeUploadUrl, resumeReadUrl, photoUploadUrl, photoReadUrl, candidateId } = await urlRes.json();

      // 2. Upload resume directly to R2 bucket
      const uploadRes = await fetch(resumeUploadUrl, {
        method: 'PUT',
        body: resumeFile,
        headers: {
          'Content-Type': resumeFile.type
        }
      });

      if (!uploadRes.ok) {
        throw new Error('Failed to upload resume to storage');
      }

      // 2-1. Upload photo if exists
      if (photoFile && photoUploadUrl) {
        const photoUploadRes = await fetch(photoUploadUrl, {
          method: 'PUT',
          body: photoFile,
          headers: {
            'Content-Type': photoFile.type
          }
        });
        if (!photoUploadRes.ok) {
          throw new Error('Failed to upload photo to storage');
        }
      }

      // 3. Submit application data
      const fd = new FormData(e.target as HTMLFormElement);
      // eslint-disable-next-line no-restricted-syntax -- API 요청 바디 기존 키 companyCode
      fd.append('companyCode', company_code);
      fd.append('jobId', jobId);
      fd.append('resumeUrl', resumeReadUrl);
      if (photoFile && photoReadUrl) {
        fd.append('photoUrl', photoReadUrl);
      }
      fd.append('candidateId', candidateId);
      fd.append('talentPoolAgreed', talentPoolAgreed ? 'true' : 'false');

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

      {/* 증명사진 첨부 (선택) */}
      <div>
        <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">증명사진 (선택)</label>
        
        {!photoFile && !photoPreview ? (
          <div 
            className={`border-2 border-dashed rounded-xl p-6 text-center transition-colors ${isPhotoDragging ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/20' : 'border-gray-300 dark:border-neutral-700 bg-gray-50 dark:bg-neutral-900/50 hover:bg-gray-100 dark:hover:bg-neutral-900'}`}
            onDragOver={(e) => { e.preventDefault(); setIsPhotoDragging(true); }}
            onDragLeave={() => setIsPhotoDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsPhotoDragging(false);
              if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                const file = e.dataTransfer.files[0];
                if (file.type.startsWith('image/')) {
                  setPhotoFile(file);
                  setPhotoPreview(URL.createObjectURL(file));
                } else {
                  alert('이미지 파일(JPG, PNG 등)만 업로드 가능합니다.');
                }
              }
            }}
          >
            <div className="flex flex-col items-center gap-2">
              <div className="w-12 h-12 bg-white dark:bg-neutral-800 rounded-full flex items-center justify-center shadow-sm border border-gray-200 dark:border-neutral-700">
                <Upload className="w-5 h-5 text-indigo-500" />
              </div>
              <div>
                <p className="text-sm font-medium text-gray-900 dark:text-white">사진 파일을 드래그하여 놓거나 클릭하여 업로드</p>
                <p className="text-xs text-gray-500 mt-1">JPG, PNG 등 이미지 형식 지원 (최대 10MB)</p>
              </div>
              <button 
                type="button"
                onClick={() => {
                  const input = document.createElement('input');
                  input.type = 'file';
                  input.accept = 'image/*';
                  input.onchange = (e: any) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      setPhotoFile(file);
                      setPhotoPreview(URL.createObjectURL(file));
                    }
                  };
                  input.click();
                }}
                className="mt-2 text-sm text-indigo-600 dark:text-indigo-400 font-medium hover:underline"
              >
                PC에서 사진 선택
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-700 rounded-xl p-4 shadow-sm">
            {photoPreview && (
              <img src={photoPreview} alt="증명사진 미리보기" className="w-16 h-20 object-cover rounded border border-gray-200 dark:border-neutral-700" />
            )}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-900 dark:text-white truncate">{photoFile?.name}</p>
              <p className="text-xs text-gray-500 mt-1">{(photoFile?.size ? photoFile.size / 1024 / 1024 : 0).toFixed(2)} MB</p>
            </div>
            <button 
              type="button" 
              onClick={() => {
                setPhotoFile(null);
                setPhotoPreview(null);
              }}
              className="p-2 text-gray-400 hover:text-red-500 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        )}
      </div>

      {/* 이력서 첨부 (필수) */}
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

      {/* 개인정보 처리방침 동의 섹션 (제30조 필수 4대 항목 명시) */}
      <div className="bg-gray-50 dark:bg-neutral-900/50 rounded-xl p-5 border border-gray-200 dark:border-neutral-700 space-y-4 text-sm text-gray-600 dark:text-gray-400">
        <h4 className="font-bold text-gray-900 dark:text-white mb-2">개인정보 수집 및 이용 동의</h4>
        
        <div className="space-y-2 mb-4 bg-white dark:bg-neutral-800 p-4 rounded-lg border border-gray-100 dark:border-neutral-800 text-xs">
          <p><strong>1. 수집 및 이용 목적:</strong> [필수] 채용 전형 진행, 본인 확인, 전형 결과 안내 / [선택] 향후 상시 채용(인재풀) 인력 검토 및 채용 기회 제공</p>
          <p><strong>2. 수집 항목:</strong> 성명, 연락처, 이메일, 학력/경력 사항, 이력서 첨부파일, 증명사진, 추가 답변내용 등</p>
          <p><strong>3. 보유 및 파기 기간:</strong> <br/>- [필수] 채용 전형 종료(불합격 확정) 후 <strong>5일 이내 파기</strong><br/>- [선택] 인재풀 동의 시 불합격 확정일로부터 <strong>6개월(180일)간 보관 후 파기</strong></p>
          <p><strong>4. 동의 거부 권리 및 불이익:</strong> 귀하는 개인정보 수집·이용 동의를 거부할 권리가 있습니다. 단, [필수] 항목 미동의 시 채용 전형 진행이 불가능하여 지원서 제출이 제한됩니다. [선택] 항목은 미동의하더라도 채용 불이익이 전혀 없습니다.</p>
        </div>

        <label className="flex items-start gap-3 cursor-pointer">
          <input 
            type="checkbox" 
            checked={privacyAgreed}
            onChange={(e) => setPrivacyAgreed(e.target.checked)}
            className="mt-1 w-4 h-4 text-indigo-600 rounded border-gray-300 focus:ring-indigo-500"
          />
          <span className="font-medium text-gray-900 dark:text-white">
            [필수] 개인정보 수집·이용 동의 (채용 전형 진행용)
          </span>
        </label>

        <label className="flex items-start gap-3 cursor-pointer">
          <input 
            type="checkbox" 
            checked={talentPoolAgreed}
            onChange={(e) => setTalentPoolAgreed(e.target.checked)}
            className="mt-1 w-4 h-4 text-indigo-600 rounded border-gray-300 focus:ring-indigo-500"
          />
          <span>
            [선택] 불합격 시 인재풀 등록 및 6개월 보관 동의
          </span>
        </label>
      </div>

      <button 
        type="submit" 
        disabled={submitting || !resumeFile || !privacyAgreed}
        className="w-full bg-indigo-600 text-white font-bold py-3 px-4 rounded-xl hover:bg-indigo-700 transition-colors disabled:opacity-50"
      >
        {submitting ? '제출 중...' : '지원하기'}
      </button>
    </form>
  );
}
