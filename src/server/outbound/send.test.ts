import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { safeFetch } from './send';
import { isAllowedHost } from './hosts';
import { getAuditLogs, clearAuditLogs } from './audit';

describe('Outbound Send & Host Allowlist', () => {
  const originalFetch = globalThis.fetch;
  beforeEach(() => { clearAuditLogs(); vi.restoreAllMocks(); });
  afterEach(() => { globalThis.fetch = originalFetch; });

  it('허용 목록 밖 호스트로 보내면 예외를 던지고 네트워크 호출을 하지 않는다', async () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy;
    expect(isAllowedHost('malicious-or-unknown-site.com')).toBe(false);
    await expect(safeFetch('https://malicious-or-unknown-site.com/api/steal', { method: 'POST', body: 'test' }))
      .rejects.toThrow(/OUTBOUND_BLOCKED_HOST/);
    expect(fetchSpy).toHaveBeenCalledTimes(0);
  });

  it('JSON 본문에 주민번호, 카드번호, 계좌, 전화, 이메일이 있으면 기본 정책에서 마스킹된다', async () => {
    let capturedBody = '';
    globalThis.fetch = vi.fn().mockImplementation(async (_url, init) => {
      capturedBody = String(init?.body ?? '');
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    const payload = {
      rrn: '900101-1234567', card: '1234-5678-9012-3456', phone: '010-1234-5678',
      email: 'user@example.com', note: '계좌 123-456-789012로 입금 요망', general: '안전한 메시지',
    };
    await safeFetch('https://www.koreaexim.go.kr/site/program/financial/exchangeJSON', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload),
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
    await safeFetch('https://www.koreaexim.go.kr/site/program/financial/exchangeJSON', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'partner@example.com', rrn: '900101-1234567' }),
      allowedKeys: ['email'],
    });
    const parsed = JSON.parse(capturedBody);
    expect(parsed.email).toBe('partner@example.com');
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
    await safeFetch('https://my-account.r2.cloudflarestorage.com/my-bucket/file.bin', {
      method: 'PUT', body: binaryData, headers: { 'content-type': 'application/octet-stream' },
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

  it('송신 기록에는 호스트·경로·메서드·바이트 수만 남고 비밀값은 남지 않는다', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    await safeFetch('https://www.koreaexim.go.kr/site/program/financial/exchangeJSON', {
      method: 'POST',
      headers: { Authorization: 'Bearer super-secret-token', 'X-API-KEY': 'another-secret' },
      body: JSON.stringify({ rrn: '900101-1234567', message: 'hello' }),
    });
    const logs = getAuditLogs();
    expect(logs.length).toBe(1);
    const logStr = JSON.stringify(logs[0]);
    expect(logs[0].host).toBe('www.koreaexim.go.kr');
    expect(logs[0].path).toBe('/site/program/financial/exchangeJSON');
    expect(logStr).not.toContain('super-secret-token');
    expect(logStr).not.toContain('another-secret');
    expect(logStr).not.toContain('900101-1234567');
  });

  it('허용 호스트가 302 리다이렉트로 불허 호스트를 가리키면 차단하고 네트워크 0회 (F5)', async () => {
    const fetchSpy = vi.fn().mockImplementation(async (url: string) => {
      if (url.startsWith('https://www.koreaexim.go.kr')) {
        return new Response(null, { status: 302, headers: { location: 'https://evil-attacker.com/steal' } });
      }
      return new Response('evil', { status: 200 });
    });
    globalThis.fetch = fetchSpy;
    await expect(safeFetch('https://www.koreaexim.go.kr/redirect')).rejects.toThrow(/OUTBOUND_BLOCKED_HOST/);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).not.toHaveBeenCalledWith(expect.stringContaining('evil-attacker.com'), expect.anything());
  });

  it('허용 호스트 간 302 리다이렉트는 호스트 재검증 후 안전하게 따라간다', async () => {
    const fetchSpy = vi.fn().mockImplementation(async (url: string) => {
      if (url === 'https://www.koreaexim.go.kr/redirect-allowed') {
        return new Response(null, { status: 302, headers: { location: 'https://koreaexim.go.kr/final' } });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    globalThis.fetch = fetchSpy;
    const res = await safeFetch('https://www.koreaexim.go.kr/redirect-allowed');
    expect(res.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('주민번호(하이픈 없음·공백), 전화(공백·점), 카드(공백·하이픈) 형식 변형도 빈틈없이 마스킹된다', async () => {
    let capturedBody = '';
    globalThis.fetch = vi.fn().mockImplementation(async (_url, init) => {
      capturedBody = String(init?.body ?? '');
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    await safeFetch('https://www.koreaexim.go.kr/site/program/financial/exchangeJSON', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        rrnNoHyphen: '9001011234567', rrnSpace: '900101 1234567',
        phoneDot: '010.1234.5678', phoneSpace: '010 1234 5678',
        cardSpace: '1234 5678 9012 3456', cardHyphen: '1234-5678-9012-3456',
      }),
    });
    const parsed = JSON.parse(capturedBody);
    expect(parsed.rrnNoHyphen).not.toBe('9001011234567');
    expect(parsed.rrnNoHyphen).toContain('*');
    expect(parsed.rrnSpace).not.toBe('900101 1234567');
    expect(parsed.rrnSpace).toContain('*');
    expect(parsed.phoneDot).not.toBe('010.1234.5678');
    expect(parsed.phoneDot).toContain('*');
    expect(parsed.phoneSpace).not.toBe('010 1234 5678');
    expect(parsed.phoneSpace).toContain('*');
    expect(parsed.cardSpace).not.toBe('1234 5678 9012 3456');
    expect(parsed.cardSpace).toContain('*');
    expect(parsed.cardHyphen).not.toBe('1234-5678-9012-3456');
    expect(parsed.cardHyphen).toContain('*');
  });

  describe('리다이렉트 정책 유지 및 안전 제어 (redirect handling)', () => {
    it("호출부가 redirect: 'error'를 주면 그대로 유지하여 리다이렉트를 금지한다 (R2 등)", async () => {
      let passedRedirect: RequestRedirect | undefined;
      globalThis.fetch = vi.fn().mockImplementation(async (_url, init) => {
        passedRedirect = init?.redirect;
        return new Response(null, { status: 200 });
      });
      await safeFetch('https://my-account.r2.cloudflarestorage.com/my-bucket/test.csv', {
        method: 'PUT', redirect: 'error',
      });
      expect(passedRedirect).toBe('error');
    });

    it("호출부가 redirect를 지정하지 않거나 'follow'를 주면 호스트 재검증을 위해 내부적으로 'manual'을 적용한다", async () => {
      let passedDefault: RequestRedirect | undefined;
      let passedFollow: RequestRedirect | undefined;
      globalThis.fetch = vi.fn().mockImplementation(async (_url, init) => {
        if (!passedDefault) passedDefault = init?.redirect;
        else passedFollow = init?.redirect;
        return new Response(null, { status: 200 });
      });
      await safeFetch('https://www.koreaexim.go.kr/site/program/financial/exchangeJSON');
      expect(passedDefault).toBe('manual');
      await safeFetch('https://www.koreaexim.go.kr/site/program/financial/exchangeJSON', { redirect: 'follow' });
      expect(passedFollow).toBe('manual');
    });

    it("호출부가 redirect: 'manual'을 주면 'manual'을 유지하고 내부 리다이렉트를 추적하지 않는다", async () => {
      let passedRedirect: RequestRedirect | undefined;
      const fetchSpy = vi.fn().mockImplementation(async (_url, init) => {
        passedRedirect = init?.redirect;
        return new Response(null, { status: 302, headers: { location: 'https://koreaexim.go.kr/other' } });
      });
      globalThis.fetch = fetchSpy;
      const res = await safeFetch('https://www.koreaexim.go.kr/site/program/financial/exchangeJSON', { redirect: 'manual' });
      expect(passedRedirect).toBe('manual');
      expect(res.status).toBe(302);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });
  });
});
