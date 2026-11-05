import { useState, useRef, useEffect } from 'react';
import { Question } from './components/CustomQuestionsSection';

interface UseApplySubmissionParams {
  company_code: string;
  jobId: string;
  questions: Question[];
  privacyAgreed: boolean;
  talentPoolAgreed: boolean;
  resumeFile: File | null;
  photoFile: File | null;
}

export function useApplySubmission({
  company_code,
  jobId,
  questions,
  privacyAgreed,
  talentPoolAgreed,
  resumeFile,
  photoFile
}: UseApplySubmissionParams) {
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const idempotencyKeyRef = useRef<string>('');

  useEffect(() => {
    idempotencyKeyRef.current = 'cand_' + crypto.randomUUID();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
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
      const payload: any = {
        resumeFileName: resumeFile.name,
        resumeContentType: resumeFile.type,
        resumeFileSize: resumeFile.size,
        // eslint-disable-next-line no-restricted-syntax -- API 요청 페이로드 기존 키 companyCode
        companyCode: company_code,
        jobId,
        idempotencyKey: idempotencyKeyRef.current
      };

      if (photoFile) {
        payload.photoFileName = photoFile.name;
        payload.photoContentType = photoFile.type;
        payload.photoFileSize = photoFile.size;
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

      const { resumeUploadUrl, resumeReadUrl, photoUploadUrl, photoReadUrl, candidateId, resumeToken } = await urlRes.json();

      const uploadRes = await fetch(resumeUploadUrl, {
        method: 'PUT',
        body: resumeFile,
        headers: { 'Content-Type': resumeFile.type }
      });
      if (!uploadRes.ok) throw new Error('Failed to upload resume to storage');

      if (photoFile && photoUploadUrl) {
        const photoUploadRes = await fetch(photoUploadUrl, {
          method: 'PUT',
          body: photoFile,
          headers: { 'Content-Type': photoFile.type }
        });
        if (!photoUploadRes.ok) throw new Error('Failed to upload photo to storage');
      }

      const fd = new FormData(e.target as HTMLFormElement);
      // eslint-disable-next-line no-restricted-syntax -- API 요청 바디 기존 키 companyCode
      fd.append('companyCode', company_code);
      fd.append('jobId', jobId);
      fd.append('resumeUrl', resumeReadUrl);
      if (resumeToken) fd.append('resumeToken', resumeToken);
      if (photoFile && photoReadUrl) fd.append('photoUrl', photoReadUrl);
      fd.append('candidateId', candidateId);
      fd.append('talentPoolAgreed', talentPoolAgreed ? 'true' : 'false');

      const customAnswers: Record<string, string> = {};
      questions.forEach((q) => {
        const val = fd.get(`custom_${q.id}`);
        if (val) customAnswers[q.question] = val.toString();
      });
      fd.append('customAnswers', JSON.stringify(customAnswers));

      const res = await fetch('/api/apply', { method: 'POST', body: fd });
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

  return {
    submitting,
    submitted,
    setSubmitted,
    handleSubmit
  };
}
