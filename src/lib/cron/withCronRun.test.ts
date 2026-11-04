import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { withCronRun } from './withCronRun';

const mockSendSecurityAlert = vi.fn();
vi.mock('@/utils/alertWebhook', () => ({
  sendSecurityAlert: (...args: any[]) => mockSendSecurityAlert(...args),
}));

let mockRunDocSet = vi.fn();
let mockSummaryDocSet = vi.fn();
let mockSummaryDocGet = vi.fn();

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => ({
    collection: (col: string) => {
      if (col === 'CronRuns') {
        return {
          doc: (docName: string) => ({
            collection: (subCol: string) => {
              if (subCol === 'runs') {
                return {
                  doc: () => ({
                    id: 'test-run-123',
                    set: mockRunDocSet,
                    delete: vi.fn(),
                  }),
                };
              }
              return {};
            },
            get: mockSummaryDocGet,
            set: mockSummaryDocSet,
          }),
        };
      }
      return {};
    },
  }),
}));

describe('withCronRun Helper', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRunDocSet.mockResolvedValue(undefined);
    mockSummaryDocSet.mockResolvedValue(undefined);
    mockSummaryDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ consecutive_failures: 0 }),
    });
  });

  it('1. 성공 시 runs 문서와 summary 문서가 ok: true 및 consecutive_failures: 0으로 기록된다', async () => {
    const handler = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: true, processed: 42 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const wrapped = withCronRun('test-cron-success', handler);
    const res = await wrapped();

    expect(handler).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(200);
    expect(mockRunDocSet).toHaveBeenCalled();
    const lastRunSetCall = mockRunDocSet.mock.calls[mockRunDocSet.mock.calls.length - 1][0];
    expect(lastRunSetCall.ok).toBe(true);
    expect(lastRunSetCall.processed).toBe(42);

    expect(mockSummaryDocSet).toHaveBeenCalled();
    const summaryCall = mockSummaryDocSet.mock.calls[0][0];
    expect(summaryCall.last_ok).toBe(true);
    expect(summaryCall.consecutive_failures).toBe(0);
  });

  it('2. 실패(오류 발생 또는 500 응답) 시 ok: false 및 consecutive_failures가 증가한다', async () => {
    mockSummaryDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ consecutive_failures: 1 }),
    });

    const handler = vi.fn().mockRejectedValue(new Error('Test internal error'));
    const wrapped = withCronRun('test-cron-failure', handler);

    await expect(wrapped()).rejects.toThrow('Test internal error');

    const lastRunSetCall = mockRunDocSet.mock.calls[mockRunDocSet.mock.calls.length - 1][0];
    expect(lastRunSetCall.ok).toBe(false);

    expect(mockSummaryDocSet).toHaveBeenCalled();
    const summaryCall = mockSummaryDocSet.mock.calls[0][0];
    expect(summaryCall.last_ok).toBe(false);
    expect(summaryCall.consecutive_failures).toBe(2);
  });

  it('3. Firestore 기록 실패 시에도 본 작업(handler) 결과에 영향을 주지 않는다', async () => {
    mockRunDocSet.mockRejectedValue(new Error('Firestore unavailable'));
    mockSummaryDocSet.mockRejectedValue(new Error('Firestore unavailable'));

    const handler = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true, count: 10 }), { status: 200 })
    );

    const wrapped = withCronRun('test-cron-db-down', handler);
    const res = await wrapped();

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.count).toBe(10);
  });

  it('4. 연속 3회 실패 시 sendSecurityAlert가 1회 발송된다', async () => {
    mockSummaryDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ consecutive_failures: 2 }),
    });

    const handler = vi.fn().mockResolvedValue(new Response('Error', { status: 500 }));
    const wrapped = withCronRun('test-cron-alert', handler);

    await wrapped();

    expect(mockSummaryDocSet).toHaveBeenCalled();
    const summaryCall = mockSummaryDocSet.mock.calls[0][0];
    expect(summaryCall.consecutive_failures).toBe(3);
    expect(mockSendSecurityAlert).toHaveBeenCalledTimes(1);
    expect(mockSendSecurityAlert.mock.calls[0][0]).toContain('3회 연속 실패');
  });

  it('5. 미인증(401) 요청은 DB 쓰기를 건너뛰어 무단 접근 DoS를 차단한다', async () => {
    const unauthReq = new Request('http://localhost/api/cron/test', {
      headers: { authorization: 'Bearer wrong' },
    });
    const handler = vi.fn().mockResolvedValue(new Response('Unauthorized', { status: 401 }));
    const wrapped = withCronRun('test-cron-unauth', handler);

    const res = await wrapped(unauthReq);
    expect(res.status).toBe(401);
    expect(mockRunDocSet).not.toHaveBeenCalled();
    expect(mockSummaryDocSet).not.toHaveBeenCalled();
  });

  it('6. 정적 검증: src/app/api/cron 하위 모든 23개 route.ts 파일이 withCronRun을 사용한다', () => {
    const cronDir = path.resolve(process.cwd(), 'src/app/api/cron');
    const entries = fs.readdirSync(cronDir, { withFileTypes: true });
    const subDirs = entries.filter((e) => e.isDirectory()).map((e) => e.name);

    expect(subDirs.length).toBeGreaterThanOrEqual(23);

    for (const dirName of subDirs) {
      const routePath = path.join(cronDir, dirName, 'route.ts');
      expect(fs.existsSync(routePath), `route.ts must exist in ${dirName}`).toBe(true);
      const content = fs.readFileSync(routePath, 'utf8');
      expect(content).toContain('withCronRun');
    }
  });
});
