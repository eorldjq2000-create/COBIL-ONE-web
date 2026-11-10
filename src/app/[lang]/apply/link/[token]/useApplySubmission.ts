import { useState, useRef, useEffect } from 'react';
import { Question } from './components/CustomQuestionsSection';

interface UseApplySubmissionParams {
  token?: string;
  company_code: string;
  jobId: string;
  questions?: Question[];
  privacyAgreed: boolean;
  talentPoolAgreed: boolean;
  resumeFile: File | null;
  photoFile?: File | null;
}

export function useApplySubmission({
  token,
  company_code,
  jobId,
  privacyAgreed,
  resumeFile,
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
    if (resumeFile.size > 10 * 1024 * 1024) {
      alert('이력서 파일은 10MB 이하만 업로드 가능합니다.');
      return;
    }

    setSubmitting(true);
    try {
      const publicToken = token || jobId;
      const arrayBuffer = await resumeFile.arrayBuffer();
      const hashBuffer = await crypto.subtle.digest('SHA-256', arrayBuffer);
      const sha256 = Array.from(new Uint8Array(hashBuffer))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');

      const mimeType = (resumeFile.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
        resumeFile.name.endsWith('.docx'))
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : 'application/pdf';

      const uploadIntentRes = await fetch(`/api/v2/recruiting/public/${publicToken}/upload-intent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(company_code ? { 'x-company-id': company_code } : {}),
        },
        body: JSON.stringify({
          mime_type: mimeType,
          size_bytes: resumeFile.size,
          sha256,
        }),
      });

      if (!uploadIntentRes.ok) {
        const errorData = await uploadIntentRes.text();
        throw new Error('Upload intent failed: ' + errorData);
      }

      const intentData = await uploadIntentRes.json();
      if (intentData.upload_url) {
        const uploadRes = await fetch(intentData.upload_url, {
          method: 'PUT',
          body: resumeFile,
          headers: { 'Content-Type': mimeType },
        });
        if (!uploadRes.ok) throw new Error('Failed to upload resume to storage');
      }

      const fd = new FormData(e.target as HTMLFormElement);
      const name = String(fd.get('name') || '').trim();
      const email = String(fd.get('email') || '').trim();

      const submitRes = await fetch(`/api/v2/recruiting/public/${publicToken}/submit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(company_code ? { 'x-company-id': company_code } : {}),
        },
        body: JSON.stringify({
          company_code: company_code || 'COMP_A',
          name,
          email,
          file_id: intentData.file_id || crypto.randomUUID(),
          consent: {
            accepted: true,
            privacy_notice_version: 'v1',
          },
        }),
      });

      if (!submitRes.ok) {
        const errorData = await submitRes.text();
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
    handleSubmit,
  };
}
