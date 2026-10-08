import { EventEmitter } from 'node:events';
import https from 'node:https';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { postWebhook, WEBHOOK_USER_AGENT } from './webhookSender';
import { safeLookup } from './ssrfGuard';

class MockClientRequest extends EventEmitter {
  write = vi.fn();
  end = vi.fn();
  destroy = vi.fn();
}

vi.mock('node:https', () => {
  return {
    default: {
      request: vi.fn(),
    },
    request: vi.fn(),
  };
});

describe('webhookSender', () => {
  let mockReq: MockClientRequest;
  let requestSpy: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockReq = new MockClientRequest();
    requestSpy = vi.mocked(https.request).mockImplementation((_url, _opts, cb: any) => {
      if (cb) {
        mockReq.once('triggerResponse', (res) => cb(res));
      }
      return mockReq as any;
    });
  });

  it('sets required headers, omit credentials, and sets options correctly', async () => {
    const headers = {
      'webhook-id': 'evt_1',
      'webhook-timestamp': '1700000000',
      'webhook-signature': 'v1,test_sig',
      'content-type': 'application/json',
    };

    const promise = postWebhook('https://example.com/webhook', '{"test":true}', headers);

    expect(requestSpy).toHaveBeenCalledTimes(1);
    const [url, opts] = requestSpy.mock.calls[0];
    expect(url).toBe('https://example.com/webhook');
    expect(opts.method).toBe('POST');
    expect(opts.lookup).toBe(safeLookup);
    expect(opts.agent).toBe(false);
    expect(opts.headers['webhook-id']).toBe('evt_1');
    expect(opts.headers['webhook-timestamp']).toBe('1700000000');
    expect(opts.headers['webhook-signature']).toBe('v1,test_sig');
    expect(opts.headers['content-type']).toBe('application/json');
    expect(opts.headers['user-agent']).toBe(WEBHOOK_USER_AGENT);
    expect(opts.headers.authorization).toBeUndefined();
    expect(opts.headers.cookie).toBeUndefined();

    const mockRes = new EventEmitter() as any;
    mockRes.statusCode = 200;
    mockRes.resume = vi.fn();
    mockReq.emit('triggerResponse', mockRes);

    const result = await promise;
    expect(result).toEqual({ ok: true, status: 200, error: null });
    expect(mockRes.resume).toHaveBeenCalled();
  });

  it('returns ok for 204 status', async () => {
    const promise = postWebhook('https://example.com/wh', '{}', {});
    const mockRes = new EventEmitter() as any;
    mockRes.statusCode = 204;
    mockRes.resume = vi.fn();
    mockReq.emit('triggerResponse', mockRes);

    const result = await promise;
    expect(result).toEqual({ ok: true, status: 204, error: null });
  });

  it('rejects redirects (301, 302, 307) and makes 0 second requests', async () => {
    for (const status of [301, 302, 307]) {
      const promise = postWebhook('https://example.com/wh', '{}', {});
      const mockRes = new EventEmitter() as any;
      mockRes.statusCode = status;
      mockRes.headers = { location: 'http://127.0.0.1/internal' }; // 28. redirect to local
      mockRes.resume = vi.fn();
      mockReq.emit('triggerResponse', mockRes);

      const result = await promise;
      expect(result).toEqual({ ok: false, status, error: 'REDIRECT_NOT_ALLOWED' });
      expect(mockRes.resume).toHaveBeenCalled();
    }
    expect(requestSpy).toHaveBeenCalledTimes(3); // exactly 1 request per call, 0 second requests
  });

  it('maps HTTP 500 status to HTTP_500', async () => {
    const promise = postWebhook('https://example.com/wh', '{}', {});
    const mockRes = new EventEmitter() as any;
    mockRes.statusCode = 500;
    mockRes.resume = vi.fn();
    mockReq.emit('triggerResponse', mockRes);

    const result = await promise;
    expect(result).toEqual({ ok: false, status: 500, error: 'HTTP_500' });
  });

  it('handles timeout error and timeout event', async () => {
    const promise = postWebhook('https://example.com/wh', '{}', {});
    mockReq.emit('timeout');
    const result = await promise;
    expect(result).toEqual({ ok: false, status: null, error: 'TIMEOUT' });
    expect(mockReq.destroy).toHaveBeenCalled();
  });

  it('maps ECONNREFUSED error to CONN_REFUSED', async () => {
    const promise = postWebhook('https://example.com/wh', '{}', {});
    const err = new Error('connect ECONNREFUSED') as any;
    err.code = 'ECONNREFUSED';
    mockReq.emit('error', err);

    const result = await promise;
    expect(result).toEqual({ ok: false, status: null, error: 'CONN_REFUSED' });
  });

  it('maps safeLookup SSRF_BLOCKED error to SSRF_BLOCKED', async () => {
    const promise = postWebhook('https://example.com/wh', '{}', {});
    const err = new Error('SSRF blocked') as any;
    err.code = 'SSRF_BLOCKED';
    mockReq.emit('error', err);

    const result = await promise;
    expect(result).toEqual({ ok: false, status: null, error: 'SSRF_BLOCKED' });
  });

  it('blocks 65KB payload with 0 requests sent', async () => {
    const largeBody = 'x'.repeat(65 * 1024);
    const result = await postWebhook('https://example.com/wh', largeBody, {});
    expect(result).toEqual({ ok: false, status: null, error: 'PAYLOAD_TOO_LARGE' });
    expect(requestSpy).toHaveBeenCalledTimes(0);
  });
});
