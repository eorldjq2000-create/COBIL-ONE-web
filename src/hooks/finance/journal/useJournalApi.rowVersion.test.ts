// @vitest-environment jsdom
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useJournalApi } from './useJournalApi';

vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (s: string) => s }) }));
vi.mock('sonner', () => ({ toast: { loading: vi.fn(), dismiss: vi.fn(), success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
vi.mock('@/lib/logger', () => ({ reportError: vi.fn() }));

const ID = 'j0000000-0000-4000-8000-000000000001';
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });

// PGR147: 확정·역분개는 서버의 현재 row_version 을 읽어 보낸다('1' 고정이면 수정된 전표는 409 STALE_VERSION).
describe('PGR147 전표 확정·역분개는 서버 row_version 을 보낸다', () => {
  let apiFetch: ReturnType<typeof vi.fn>;
  beforeEach(() => { apiFetch = vi.fn(); });
  const hook = () => renderHook(() => useJournalApi({ company_code: 'C1', apiFetch: apiFetch as any })).result;

  it('1. 확정은 단건 조회의 row_version(3)을 confirm 본문에 넣는다', async () => {
    apiFetch
      .mockResolvedValueOnce(json({ id: ID, row_version: '3', status: 'DRAFT' }))
      .mockResolvedValueOnce(json({ id: ID, row_version: '4', status: 'POSTED' }));
    const r = hook();
    let ok = false;
    await act(async () => { ok = await r.current.handleStatusChange(ID, 'POSTED'); });
    expect(ok).toBe(true);
    expect(apiFetch.mock.calls[0][0]).toBe(`/api/v2/journal-entries/${ID}`);
    expect(apiFetch.mock.calls[1][0]).toBe(`/api/v2/journal-entries/${ID}/confirm`);
    expect(JSON.parse(apiFetch.mock.calls[1][1].body)).toEqual({ row_version: '3' });
  });

  it('2. 역분개도 단건 조회의 row_version(5)을 보낸다', async () => {
    apiFetch
      .mockResolvedValueOnce(json({ id: ID, row_version: '5', status: 'POSTED' }))
      .mockResolvedValueOnce(json({ id: 'r1', status: 'POSTED' }));
    const r = hook();
    let ok = false;
    await act(async () => { ok = await r.current.handleReverse(ID, '오류 정정'); });
    expect(ok).toBe(true);
    expect(apiFetch.mock.calls[1][0]).toBe(`/api/v2/journal-entries/${ID}/reverse`);
    const body = JSON.parse(apiFetch.mock.calls[1][1].body);
    expect(body.row_version).toBe('5');
    expect(body.reason).toBe('오류 정정');
  });

  it('3. 단건 조회가 실패하면 false 이고 confirm 을 부르지 않는다', async () => {
    apiFetch.mockResolvedValueOnce(json({ error: { code: 'NOT_FOUND', message: 'x' } }, 404));
    const r = hook();
    let ok = true;
    await act(async () => { ok = await r.current.handleStatusChange(ID, 'POSTED'); });
    expect(ok).toBe(false);
    expect(apiFetch).toHaveBeenCalledTimes(1);
  });

  it('4. 임시 전표 수정(updateJournalEntry)은 row_version을 읽어 PATCH /api/v2/journal-entries/[id]로 보낸다', async () => {
    apiFetch
      .mockResolvedValueOnce(json({ id: ID, row_version: '7', status: 'DRAFT' }))
      .mockResolvedValueOnce(json({ id: ID, row_version: '8', status: 'DRAFT' }));
    const r = hook();
    let ok = false;
    await act(async () => {
      ok = await r.current.updateJournalEntry(ID, {
        header: { posting_date: '2026-11-23', description: '수정 전표' },
        lines: [],
      });
    });
    expect(ok).toBe(true);
    expect(apiFetch.mock.calls[0][0]).toBe(`/api/v2/journal-entries/${ID}`);
    expect(apiFetch.mock.calls[1][0]).toBe(`/api/v2/journal-entries/${ID}`);
    expect(apiFetch.mock.calls[1][1].method).toBe('PATCH');
    expect(JSON.parse(apiFetch.mock.calls[1][1].body)).toMatchObject({
      row_version: '7',
      header: { posting_date: '2026-11-23', description: '수정 전표' },
    });
  });
});
