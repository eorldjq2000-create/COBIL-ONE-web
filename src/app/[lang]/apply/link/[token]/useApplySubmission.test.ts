import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import crypto from 'node:crypto';

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react');
  return {
    ...actual,
    useState: <T>(init: T): [T, (val: T) => void] => [init, vi.fn()],
    useRef: <T>(init: T): { current: T } => ({ current: init }),
    useEffect: (fn: () => void) => fn(),
  };
});

import { useApplySubmission } from './useApplySubmission';

describe('useApplySubmission hook', () => {
  const originalFormData = global.FormData;
  const fileBytes = Buffer.from('mock-resume-content-bytes-12345');
  const expectedSha256 = crypto.createHash('sha256').update(fileBytes).digest('hex');

  const createFakeResumeFile = () =>
    ({
      name: 'resume.pdf',
      type: 'application/pdf',
      size: 1024 * 300,
      arrayBuffer: async () => fileBytes.buffer.slice(fileBytes.byteOffset, fileBytes.byteOffset + fileBytes.byteLength),
    } as unknown as File);

  const fakeEvent = { preventDefault: vi.fn(), target: {} as HTMLFormElement } as unknown as React.FormEvent;
  const defaultParams = (resumeFile: File) => ({
    company_code: 'COMP',
    jobId: 'JOB',
    questions: [],
    privacyAgreed: true,
    talentPoolAgreed: true,
    resumeFile,
    photoFile: null,
  });

  beforeEach(() => {
    vi.clearAllMocks();
    global.alert = vi.fn();

    if (!global.crypto?.subtle) {
      // @ts-ignore
      global.crypto = crypto.webcrypto;
    }
    if (typeof global.crypto?.randomUUID === 'function') {
      vi.spyOn(global.crypto, 'randomUUID').mockReturnValue('test-uuid-1234');
    } else {
      // @ts-ignore
      global.crypto.randomUUID = () => 'test-uuid-1234';
    }

    class TestFormData {
      private data = new Map<string, any>([['name', '홍길동'], ['email', 'test@example.com']]);
      append(key: string, value: any) { this.data.set(key, value); }
      get(key: string) { return this.data.get(key) ?? null; }
    }
    // @ts-ignore
    global.FormData = TestFormData;
  });

  afterEach(() => {
    global.FormData = originalFormData;
  });

  it('업로드 URL 요청 시 resumeFileSize 를 전송하고 반환된 resumeToken 을 apply 로 전달한다', async () => {
    const resumeFile = createFakeResumeFile();
    const fetchMock = vi.fn();
    global.fetch = fetchMock;

    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ upload_url: 'https://upload.example.com/resume', file_id: 'file-intent-id-999' }),
      })
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({
        ok: true,
        text: async () => JSON.stringify({ success: true }),
      });

    const hook = useApplySubmission(defaultParams(resumeFile));
    await hook.handleSubmit(fakeEvent);

    expect(fetchMock).toHaveBeenCalledTimes(3);

    // Call 0: upload-intent POST
    const intentCall = fetchMock.mock.calls[0];
    expect(intentCall[0]).toBe('/api/v2/recruiting/public/JOB/upload-intent');
    expect(intentCall[1].method).toBe('POST');
    const intentHeaders = intentCall[1].headers as Record<string, string>;
    expect(intentHeaders['Content-Type']).toBe('application/json');
    expect(intentHeaders['x-company-id']).toBe('COMP');
    const intentBody = JSON.parse(intentCall[1].body);
    expect(intentBody.size_bytes).toBe(1024 * 300);
    expect(intentBody.sha256).toBe(expectedSha256);
    expect(intentBody.mime_type).toBe('application/pdf');

    // Call 1: upload PUT
    const putCall = fetchMock.mock.calls[1];
    expect(putCall[0]).toBe('https://upload.example.com/resume');
    expect(putCall[1].method).toBe('PUT');
    expect(putCall[1].body).toBe(resumeFile);
    expect(putCall[1].headers).toEqual({ 'Content-Type': 'application/pdf' });

    // Call 2: submit POST
    const submitCall = fetchMock.mock.calls[2];
    expect(submitCall[0]).toBe('/api/v2/recruiting/public/JOB/submit');
    expect(submitCall[1].method).toBe('POST');
    const submitHeaders = submitCall[1].headers as Record<string, string>;
    expect(submitHeaders['Content-Type']).toBe('application/json');
    expect(submitHeaders['x-company-id']).toBe('COMP');
    const submitBody = JSON.parse(submitCall[1].body);
    expect(submitBody.file_id).toBe('file-intent-id-999');
    expect(submitBody.company_code).toBe('COMP');
    expect(submitBody.name).toBe('홍길동');
    expect(submitBody.email).toBe('test@example.com');
    expect(submitBody.consent).toEqual({ accepted: true, privacy_notice_version: 'v1' });
  });

  it('업로드 의도가 ok:false 면 PUT·제출 호출 0회, 오류 상태로 끝난다', async () => {
    const resumeFile = createFakeResumeFile();
    const fetchMock = vi.fn();
    global.fetch = fetchMock;

    fetchMock.mockResolvedValueOnce({ ok: false, text: async () => 'Intent rejected' });

    const hook = useApplySubmission(defaultParams(resumeFile));
    await hook.handleSubmit(fakeEvent);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v2/recruiting/public/JOB/upload-intent');
    expect(global.alert).toHaveBeenCalledWith(expect.stringContaining('Upload intent failed: Intent rejected'));
  });

  it('PUT 이 ok:false 면 제출 호출 0회, 오류 상태로 끝난다', async () => {
    const resumeFile = createFakeResumeFile();
    const fetchMock = vi.fn();
    global.fetch = fetchMock;

    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ upload_url: 'https://upload.example.com/resume', file_id: 'file-intent-id-999' }),
      })
      .mockResolvedValueOnce({ ok: false, status: 500 });

    const hook = useApplySubmission(defaultParams(resumeFile));
    await hook.handleSubmit(fakeEvent);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v2/recruiting/public/JOB/upload-intent');
    expect(fetchMock.mock.calls[1][0]).toBe('https://upload.example.com/resume');
    expect(global.alert).toHaveBeenCalledWith(expect.stringContaining('Failed to upload resume to storage'));
  });
});
