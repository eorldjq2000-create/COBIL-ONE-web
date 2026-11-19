// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/v2/client', () => ({ v2Fetch: vi.fn() }));
vi.mock('../tradeUpload.logic', () => ({ sha256Hex: vi.fn(async () => 'ab'.repeat(32)) }));

import { v2Fetch } from '@/lib/v2/client';
import { useTradeUpload } from '../useTradeUpload';
import { parseLcRow } from '../lcRequests';

const file = { name: 'bl.pdf', type: 'application/pdf', size: 3, arrayBuffer: async () => new ArrayBuffer(3) } as unknown as File;

function mockServer() {
  vi.mocked(v2Fetch).mockImplementation(async (url: string) => {
    if (url === '/api/v2/r/trade-documents') return { id: 'td-1', row_version: '1' };
    if (url === '/api/v2/files/upload-intent') return { file_id: 'f-1', upload_url: '/api/v2/files/upload' };
    if (url === '/api/v2/r/trade-documents/td-1/transition') return { id: 'td-1', row_version: '3' };
    if (url === '/api/v2/r/trade-documents/td-1') return { id: 'td-1', row_version: '2' };
    return {};
  });
}

afterEach(() => {
  vi.mocked(v2Fetch).mockReset();
});

describe('PGR129 무역 서류·신용장 row_version', () => {
  it('업로드는 파일 연결 PATCH 에 등록 row_version 을 싣고 상태는 DRAFT→UPLOADED 전이로 바꾼다', async () => {
    mockServer();
    const { result } = renderHook(() => useTradeUpload({ access: { sw: true, w: true, v: true }, onChanged: vi.fn() }));
    let ok = false;
    await act(async () => { ok = await result.current.upload({ docType: 'BL', files: [file], lcId: null }); });
    expect(ok).toBe(true);
    const calls = vi.mocked(v2Fetch).mock.calls as unknown as [string, { method: string; body?: string }][];
    const patch = calls.find(([u, i]) => u === '/api/v2/r/trade-documents/td-1' && i.method === 'PATCH');
    expect(patch && JSON.parse(patch[1].body as string)).toEqual({ file_object_id: 'f-1', row_version: '1' });
    const trans = calls.find(([u]) => u === '/api/v2/r/trade-documents/td-1/transition');
    expect(trans && trans[1].method).toBe('POST');
    expect(trans && JSON.parse(trans[1].body as string)).toEqual({ from: 'DRAFT', to: 'UPLOADED' });
    expect(calls.findIndex(([u]) => u.endsWith('/transition'))).toBeGreaterThan(calls.indexOf(patch as never));
  });

  it('업로드 뒤 읽기 요청은 전이 응답의 row_version 을 숫자로 보낸다', async () => {
    mockServer();
    const { result } = renderHook(() => useTradeUpload({ access: { sw: true, w: true, v: true }, onChanged: vi.fn() }));
    await act(async () => { await result.current.upload({ docType: 'BL', files: [file], lcId: null }); });
    await act(async () => { await result.current.startRead(); });
    const calls = vi.mocked(v2Fetch).mock.calls as unknown as [string, { method: string; body?: string }][];
    const extract = calls.find(([u]) => u === '/api/v2/trade/documents/td-1/extract');
    expect(extract && JSON.parse(extract[1].body as string).row_version).toBe(3);
  });

  it('신용장 목록 행은 rev 가 없으면 row_version 을 rev 로 읽는다', () => {
    expect(parseLcRow({ id: 'lc-1', lc_no: 'M12AB', row_version: '5', amount: '10', currency_code: 'USD' })?.rev).toBe(5);
  });

  it('신용장 목록 행은 rev 가 있으면 그대로 쓴다', () => {
    expect(parseLcRow({ id: 'lc-1', lc_no: 'M12AB', rev: 2, row_version: '5' })?.rev).toBe(2);
  });
});
