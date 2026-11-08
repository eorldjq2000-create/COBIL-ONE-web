import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { safeFetch } from './send';
import { isAllowedHost } from './hosts';
import { maskPersonalInfo } from './mask';
import { getAuditLogs, clearAuditLogs } from './audit';

describe('Outbound Send & Host Allowlist', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    clearAuditLogs();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('허용 목록 밖 호스트로 보내면 예외를 던지고 네트워크 호출을 하지 않는다', async () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy;

    const blockedUrl = 'https://malicious-or-unknown-site.com/api/steal';
    expect(isAllowedHost('malicious-or-unknown-site.com')).toBe(false);

    await expect(safeFetch(blockedUrl, { method: 'POST', body: 'test' })).rejects.toThrow(
      /OUTBOUND_BLOCKED_HOST/
    );
    expect(fetchSpy).toHaveBeenCalledTimes(0);
  });

  it('JSON 본문에 주민번호, 카드번호, 계좌, 전화, 이메일이 있으면 기본 정책에서 마스킹된다', async () => {
    let capturedBody = '';
    globalThis.fetch = vi.fn().mockImplementation(async (_url, init) => {
      capturedBody = String(init?.body ?? '');
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    const payload = {
      rrn: '900101-1234567',
      card: '1234-5678-9012-3456',
      phone: '010-1234-5678',
      email: 'user@example.com',
      note: '계좌 123-456-789012로 입금 요망',
      general: '안전한 메시지',
    };

    await safeFetch('https://www.koreaexim.go.kr/site/program/financial/exchangeJSON', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const parsed = JSON.parse(capturedBody);
    expect(parsed.rrn).not.toBe('900101-1234567');
    expect(parsed.rrn).toContain('*');
    expect(parsed.card).toContain('*');
    expect(parsed.phone).toContain('*');
    expect(parsed.email).toContain('*');
    expect(parsed.general).toBe('안전한 메시지');
  });

  it('호출부가 allowedKeys에 명시한 키만 원문으로 통과한다 (허용 목록 방식)', async () => {
    let capturedBody = '';
    globalThis.fetch = vi.fn().mockImplementation(async (_url, init) => {
      capturedBody = String(init?.body ?? '');
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    const payload = {
      email: 'business-partner@example.com',
      rrn: '900101-1234567',
    };

    await safeFetch('https://www.koreaexim.go.kr/site/program/financial/exchangeJSON', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      allowedKeys: ['email'],
    });

    const parsed = JSON.parse(capturedBody);
    expect(parsed.email).toBe('business-partner@example.com');
    expect(parsed.rrn).not.toBe('900101-1234567');
    expect(parsed.rrn).toContain('*');
  });

  it('바이너리 본문(R2 업로드 등)은 본문을 건드리지 않고 호스트 검사 및 송신 기록을 남긴다', async () => {
    let receivedBuffer: Uint8Array | undefined;
    globalThis.fetch = vi.fn().mockImplementation(async (_url, init) => {
      receivedBuffer = init?.body as Uint8Array;
      return new Response(null, { status: 200 });
    });

    const binaryData = new Uint8Array([10, 20, 30, 40, 50]);
    const r2Url = 'https://my-account.r2.cloudflarestorage.com/my-bucket/file.bin';

    await safeFetch(r2Url, {
      method: 'PUT',
      body: binaryData,
      headers: {
        'content-type': 'application/octet-stream',
        Authorization: 'AWS4-HMAC-SHA256 Credential=SECRETKEY...',
      },
    });

    expect(receivedBuffer).toBeDefined();
    expect(Array.from(receivedBuffer!)).toEqual([10, 20, 30, 40, 50]);

    const logs = getAuditLogs();
    expect(logs.length).toBeGreaterThan(0);
    const lastLog = logs[logs.length - 1];
    expect(lastLog.host).toBe('my-account.r2.cloudflarestorage.com');
    expect(lastLog.method).toBe('PUT');
    expect(lastLog.byteLength).toBe(5);
    expect(lastLog.maskedCount).toBe(0);
  });

  it('송신 기록에는 호스트·경로·메서드·바이트 수·가린 항목 수만 남고 본문·헤더 값(Authorization)은 남지 않는다', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));

    await safeFetch('https://www.koreaexim.go.kr/site/program/financial/exchangeJSON', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer super-secret-token',
        'X-API-KEY': 'another-secret',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ rrn: '900101-1234567', message: 'hello' }),
    });

    const logs = getAuditLogs();
    expect(logs.length).toBe(1);
    const log = logs[0];
    expect(log.host).toBe('www.koreaexim.go.kr');
    expect(log.path).toBe('/site/program/financial/exchangeJSON');
    expect(log.method).toBe('POST');
    expect(typeof log.byteLength).toBe('number');
    expect(log.maskedCount).toBeGreaterThanOrEqual(1);

    const logStr = JSON.stringify(log);
    expect(logStr).not.toContain('super-secret-token');
    expect(logStr).not.toContain('another-secret');
    expect(logStr).not.toContain('900101-1234567');
    expect(logStr).not.toContain('hello');
  });
});
