import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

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

  beforeEach(() => {
    vi.clearAllMocks();
    global.alert = vi.fn();
    if (typeof global.crypto?.randomUUID !== 'function') {
      // @ts-ignore
      global.crypto = { randomUUID: () => 'test-uuid-1234' };
    } else {
      vi.spyOn(global.crypto, 'randomUUID').mockReturnValue('test-uuid-1234');
    }

    class TestFormData {
      private map = new Map<string, any>();
      constructor(_form?: any) {}
      append(key: string, value: any) {
        this.map.set(key, value);
      }
      get(key: string) {
        return this.map.get(key) ?? null;
      }
    }
    // @ts-ignore
    global.FormData = TestFormData;
  });

  afterEach(() => {
    global.FormData = originalFormData;
  });

  it('업로드 URL 요청 시 resumeFileSize 를 전송하고 반환된 resumeToken 을 apply 로 전달한다', async () => {
    const resumeFile = {
      name: 'my_resume.pdf',
      type: 'application/pdf',
      size: 1024 * 300,
    } as unknown as File;

    const fetchMock = vi.fn();
    global.fetch = fetchMock;

    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          candidateId: 'cand_test_1',
          resumeUploadUrl: 'https://upload.example.com/resume',
          resumeReadUrl: 'public/코빌원/COMP/JOB/cand_test_1_resume_my_resume.pdf',
          resumeToken: 'mock.hmac.token',
        }),
      })
      .mockResolvedValueOnce({ ok: true }) // upload PUT
      .mockResolvedValueOnce({ ok: true, json: async () => ({ success: true }) }); // /api/apply POST

    const hook = useApplySubmission({
      company_code: 'COMP',
      jobId: 'JOB',
      questions: [],
      privacyAgreed: true,
      talentPoolAgreed: true,
      resumeFile,
      photoFile: null,
    });

    const form = {
      get: vi.fn(() => null),
    };
    const fakeEvent = {
      preventDefault: vi.fn(),
      target: form,
    } as unknown as React.FormEvent;

    await hook.handleSubmit(fakeEvent);

    expect(fetchMock).toHaveBeenCalledTimes(3);

    // 1st call: /api/apply/upload-url
    const uploadUrlCall = fetchMock.mock.calls[0];
    expect(uploadUrlCall[0]).toBe('/api/apply/upload-url');
    const uploadPayload = JSON.parse(uploadUrlCall[1].body);
    expect(uploadPayload.resumeFileSize).toBe(1024 * 300);

    // 3rd call: /api/apply
    const applyCall = fetchMock.mock.calls[2];
    expect(applyCall[0]).toBe('/api/apply');
    const formData = applyCall[1].body as FormData;
    expect(formData.get('resumeToken')).toBe('mock.hmac.token');
  });
});
