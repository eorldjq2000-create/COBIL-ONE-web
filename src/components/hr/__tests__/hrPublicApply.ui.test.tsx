import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ApplyForm from '@/app/[lang]/apply/link/[token]/ApplyForm';
import LegacyApplyForm from '@/app/[lang]/apply/[companyCode]/[jobId]/ApplyForm';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (v: string) => v }),
}));
vi.mock('sonner', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

describe('Public Recruiting Apply UI', () => {
  afterEach(cleanup);

  it('should load public job posting via /api/v2/recruiting/public/[token] and submit application with resume', async () => {
    let uploadIntentRes: { status: number; body: { file_id: string; upload_url: string } } | null = null;
    let submitRes: { status: number; body: { application_id: string } } | null = null;

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method || 'GET';

      if (url.includes('/api/v2/recruiting/public/test-token') && method === 'GET') {
        return new Response(JSON.stringify({
          title: '프론트엔드 개발자',
          position: '프론트엔드',
          formSnapshot: [],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      if (url.includes('/api/v2/recruiting/public/test-token/upload-intent') && method === 'POST') {
        const body = JSON.parse(String(init?.body || '{}'));
        if (body.mime_type && body.size_bytes && body.sha256) {
          uploadIntentRes = {
            status: 200,
            body: { file_id: '11111111-1111-4111-8111-111111111111', upload_url: 'https://storage.test/upload' },
          };
          return new Response(JSON.stringify(uploadIntentRes.body), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ error: 'bad body' }), { status: 400 });
      }

      if (url.startsWith('https://storage.test/upload') && method === 'PUT') {
        return new Response(null, { status: 200 });
      }

      if (url.includes('/api/v2/recruiting/public/test-token/submit') && method === 'POST') {
        const body = JSON.parse(String(init?.body || '{}'));
        if (body.company_code && body.name && body.email && body.file_id && body.consent?.accepted) {
          submitRes = {
            status: 200,
            body: { application_id: '22222222-2222-4222-8222-222222222222' },
          };
          return new Response(JSON.stringify(submitRes.body), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ error: 'invalid payload' }), { status: 400 });
      }

      return new Response(JSON.stringify({ error: 'not found' }), { status: 404 });
    });

    vi.stubGlobal('fetch', fetchMock);

    render(
      <ApplyForm
        token="test-token"
        companyCode="COMP_A"
        jobId="job-1"
        questions={[]}
      />
    );

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/api/v2/recruiting/public/test-token'),
        expect.anything()
      );
    });

    fireEvent.change(screen.getByLabelText(/이름 \*/), { target: { value: '홍길동' } });
    fireEvent.change(screen.getByLabelText(/이메일 \*/), { target: { value: 'hong@example.com' } });
    fireEvent.change(screen.getByLabelText(/연락처 \*/), { target: { value: '010-1234-5678' } });

    const file = new File(['%PDF-1.4 test resume content'], 'resume.pdf', { type: 'application/pdf' });
    const fileInput = document.getElementById('resume-upload') as HTMLInputElement;
    if (fileInput) {
      fireEvent.change(fileInput, { target: { files: [file] } });
    }

    const privacyCheckbox = screen.getByLabelText(/\[필수\] 개인정보 수집·이용 동의/);
    fireEvent.click(privacyCheckbox);

    const submitBtn = screen.getByRole('button', { name: /지원하기/ });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(uploadIntentRes).not.toBeNull();
      expect(uploadIntentRes!.status).toBe(200);
      expect(submitRes).not.toBeNull();
      expect(submitRes!.status).toBe(200);
      expect(submitRes!.body.application_id).toBeDefined();
    });
  });

  it('legacy apply form routes submission to v2 public endpoints instead of legacy /api/apply', async () => {
    const calls: { url: string; method: string }[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method || 'GET';
      calls.push({ url, method });

      if (url.includes('/api/v2/recruiting/public/job-legacy/upload-intent') && method === 'POST') {
        return new Response(JSON.stringify({ file_id: 'file-123', upload_url: '' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url.includes('/api/v2/recruiting/public/job-legacy/submit') && method === 'POST') {
        return new Response(JSON.stringify({ application_id: 'app-999' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ error: 'not found' }), { status: 404 });
    });

    vi.stubGlobal('fetch', fetchMock);

    const { container } = render(
      <LegacyApplyForm
        company_code="COMP_A"
        jobId="job-legacy"
        questions={[]}
      />
    );

    fireEvent.change(screen.getByLabelText(/이름 \*/), { target: { value: '이몽룡' } });
    fireEvent.change(screen.getByLabelText(/이메일 \*/), { target: { value: 'lee@example.com' } });
    fireEvent.change(screen.getByLabelText(/연락처 \*/), { target: { value: '010-9876-5432' } });

    const form = container.querySelector('form')!;
    fireEvent.submit(form);

    await waitFor(() => {
      expect(calls.some(c => c.url.includes('/api/v2/recruiting/public/job-legacy/submit'))).toBe(true);
      expect(calls.some(c => c.url === '/api/apply')).toBe(false);
    });
  });
});
