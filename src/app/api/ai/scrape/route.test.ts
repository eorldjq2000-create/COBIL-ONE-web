import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  scrapeWebToMarkdown: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/ai/firecrawl', () => ({ scrapeWebToMarkdown: mocks.scrapeWebToMarkdown }));

import { POST } from './route';

describe('POST /api/ai/scrape', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('11. 🔴 미인증: 401 반환, scrapeWebToMarkdown 호출 0회', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

    const req = new NextRequest('http://localhost/api/ai/scrape', {
      method: 'POST',
      body: JSON.stringify({ url: 'https://example.com' }),
    });

    const response = await POST(req);
    expect(response.status).toBe(401);
    expect(mocks.scrapeWebToMarkdown).toHaveBeenCalledTimes(0);
  });

  it('12. 🔴 http://169.254.169.254/...: 400 반환, 호출 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'test-user',
      userData: { company_code: 'test-comp' },
    });

    const req = new NextRequest('http://localhost/api/ai/scrape', {
      method: 'POST',
      body: JSON.stringify({ url: 'http://169.254.169.254/latest/meta-data/' }),
    });

    const response = await POST(req);
    expect(response.status).toBe(400);
    const json = await response.json();
    expect(json.error).toContain('차단');
    expect(mocks.scrapeWebToMarkdown).toHaveBeenCalledTimes(0);
  });

  it('13. 🔴 http://localhost:3000/..., http://192.168.0.1/: 400 반환, 호출 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'test-user',
      userData: { company_code: 'test-comp' },
    });

    // Case A: localhost
    const reqLocalhost = new NextRequest('http://localhost/api/ai/scrape', {
      method: 'POST',
      body: JSON.stringify({ url: 'http://localhost:3000/internal-api' }),
    });
    const resLocalhost = await POST(reqLocalhost);
    expect(resLocalhost.status).toBe(400);
    expect(mocks.scrapeWebToMarkdown).toHaveBeenCalledTimes(0);

    // Case B: 192.168.0.1
    const reqPrivate = new NextRequest('http://localhost/api/ai/scrape', {
      method: 'POST',
      body: JSON.stringify({ url: 'http://192.168.0.1/admin' }),
    });
    const resPrivate = await POST(reqPrivate);
    expect(resPrivate.status).toBe(400);
    expect(mocks.scrapeWebToMarkdown).toHaveBeenCalledTimes(0);
  });

  it('14. 🔴 file:///etc/passwd: 400 반환, 호출 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'test-user',
      userData: { company_code: 'test-comp' },
    });

    const req = new NextRequest('http://localhost/api/ai/scrape', {
      method: 'POST',
      body: JSON.stringify({ url: 'file:///etc/passwd' }),
    });

    const response = await POST(req);
    expect(response.status).toBe(400);
    const json = await response.json();
    expect(json.error).toContain('차단');
    expect(mocks.scrapeWebToMarkdown).toHaveBeenCalledTimes(0);
  });

  it('15. 인증 + 정상 외부 URL: 통과, 호출 1회', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'test-user',
      userData: { company_code: 'test-comp' },
    });
    mocks.scrapeWebToMarkdown.mockResolvedValue({
      success: true,
      markdown: '# Sample Markdown',
    });

    const req = new NextRequest('http://localhost/api/ai/scrape', {
      method: 'POST',
      body: JSON.stringify({ url: 'https://example.com/blog' }),
    });

    const response = await POST(req);
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.success).toBe(true);
    expect(json.markdown).toBe('# Sample Markdown');
    expect(mocks.scrapeWebToMarkdown).toHaveBeenCalledTimes(1);
    expect(mocks.scrapeWebToMarkdown).toHaveBeenCalledWith('https://example.com/blog');
  });
});
