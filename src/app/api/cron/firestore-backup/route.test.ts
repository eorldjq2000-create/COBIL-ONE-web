import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { POST } from './route';

const mockSystemLogsAdd = vi.fn().mockResolvedValue({ id: 'mock_log_id' });
const mockCollection = vi.fn((colName: string) => {
  if (colName === 'SystemLogs') {
    return {
      add: mockSystemLogsAdd,
    };
  }
  return {};
});

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => ({
    collection: mockCollection,
  }),
}));

const mockFetchWithTimeout = vi.fn();
vi.mock('@/lib/fetchWithTimeout', () => ({
  fetchWithTimeout: (...args: any[]) => mockFetchWithTimeout(...args),
}));

vi.mock('google-auth-library', () => {
  class MockGoogleAuth {
    getClient = vi.fn().mockResolvedValue({
      getAccessToken: vi.fn().mockResolvedValue({ token: 'mock_gcp_access_token' }),
    });
  }
  return {
    GoogleAuth: MockGoogleAuth,
  };
});

describe('POST /api/cron/firestore-backup', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CRON_SECRET = 'test_cron_secret';
    process.env.FIRESTORE_BACKUP_BUCKET = 'test-cobilone-backup-bucket';
    process.env.FIREBASE_PROJECT_ID = 'test-cobil-project';
    process.env.FIREBASE_CLIENT_EMAIL = 'firebase-adminsdk@test-cobil-project.iam.gserviceaccount.com';
    process.env.FIREBASE_PRIVATE_KEY = '-----BEGIN PRIVATE KEY-----\nMIIEvgIBADANBgkqhkiG9w0BAQEFAASCBKgwggSkAgEAAoIBAQC3\n-----END PRIVATE KEY-----';
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('시크릿이 없거나 틀리면 401을 반환해야 한다', async () => {
    // 1. 헤더 없음
    const reqWithoutAuth = new Request('http://localhost/api/cron/firestore-backup', {
      method: 'POST',
    });
    const resNoAuth = await POST(reqWithoutAuth);
    expect(resNoAuth.status).toBe(401);
    const jsonNoAuth = await resNoAuth.json();
    expect(jsonNoAuth.error).toBe('Unauthorized');

    // 2. 잘못된 헤더
    const reqWrongAuth = new Request('http://localhost/api/cron/firestore-backup', {
      method: 'POST',
      headers: { Authorization: 'Bearer invalid_secret' },
    });
    const resWrongAuth = await POST(reqWrongAuth);
    expect(resWrongAuth.status).toBe(401);
  });

  it('FIRESTORE_BACKUP_BUCKET 환경변수가 없으면 503과 명시적 에러를 반환해야 한다', async () => {
    delete process.env.FIRESTORE_BACKUP_BUCKET;

    const req = new Request('http://localhost/api/cron/firestore-backup', {
      method: 'POST',
      headers: { Authorization: 'Bearer test_cron_secret' },
    });

    const res = await POST(req);
    expect(res.status).toBe(503);
    const json = await res.json();
    expect(json.error).toBe('BACKUP_BUCKET_NOT_CONFIGURED');
  });

  it('정상 호출 시 Google Cloud REST export API를 호출하고 SystemLogs에 기록해야 한다', async () => {
    const mockOperationName = 'projects/test-cobil-project/databases/(default)/operations/export_op_98765';
    mockFetchWithTimeout.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ name: mockOperationName }),
    });

    const req = new Request('http://localhost/api/cron/firestore-backup', {
      method: 'POST',
      headers: { Authorization: 'Bearer test_cron_secret' },
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();

    expect(json.ok).toBe(true);
    expect(json.operationName).toBe(mockOperationName);
    expect(json.outputUriPrefix).toBe('gs://test-cobilone-backup-bucket');

    // fetch 호출 URL 및 인자 검증
    expect(mockFetchWithTimeout).toHaveBeenCalledTimes(1);
    const [calledUrl, fetchOptions] = mockFetchWithTimeout.mock.calls[0];
    expect(calledUrl).toBe(
      'https://firestore.googleapis.com/v1/projects/test-cobil-project/databases/(default):exportDocuments'
    );
    expect(fetchOptions.method).toBe('POST');
    expect(fetchOptions.headers.Authorization).toBe('Bearer mock_gcp_access_token');
    const parsedBody = JSON.parse(fetchOptions.body);
    expect(parsedBody.outputUriPrefix).toBe('gs://test-cobilone-backup-bucket');

    // SystemLogs 기록 검증
    expect(mockSystemLogsAdd).toHaveBeenCalledTimes(1);
    const loggedData = mockSystemLogsAdd.mock.calls[0][0];
    expect(loggedData.type).toBe('backup');
    expect(loggedData.status).toBe('SUCCESS');
    expect(loggedData.success).toBe(true);
    expect(loggedData.operationName).toBe(mockOperationName);
    expect(loggedData.outputUriPrefix).toBe('gs://test-cobilone-backup-bucket');
  });

  it('Google API 에러 응답 시 해당 상태코드 반환 및 SystemLogs FAIL 기록을 남겨야 한다', async () => {
    mockFetchWithTimeout.mockResolvedValueOnce({
      ok: false,
      status: 403,
      text: async () => JSON.stringify({ error: { message: 'Cloud IAM Permission Denied' } }),
    });

    const req = new Request('http://localhost/api/cron/firestore-backup', {
      method: 'POST',
      headers: { Authorization: 'Bearer test_cron_secret' },
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    const json = await res.json();

    expect(json.error).toBe('Export failed');
    expect(json.message).toContain('Cloud IAM Permission Denied');

    // SystemLogs FAIL 기록 검증
    expect(mockSystemLogsAdd).toHaveBeenCalledTimes(1);
    const loggedData = mockSystemLogsAdd.mock.calls[0][0];
    expect(loggedData.type).toBe('backup');
    expect(loggedData.status).toBe('FAIL');
    expect(loggedData.success).toBe(false);
    expect(loggedData.error).toContain('Cloud IAM Permission Denied');
  });
});
