import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import { POST as reissuePost } from './link/reissue/route';
import { POST as copyPost } from './link/copy/route';
import { POST as cancelPost } from './cancel/route';
import { POST as closePost } from './close/route';
import { verifyUser } from '@/lib/api-auth';
import { requireWarehouseWrite } from '@/lib/dispatch/requireWarehouseWrite';
import { reissueDriverLink } from '@/services/logistics/dispatchLinkReissue';
import { cancelDispatchSheet, closeDispatchSheet } from '@/services/logistics/dispatchEnd';
import { writeEvent } from '@/lib/audit/accessLog';

vi.mock('@/lib/api-auth', () => ({ verifyUser: vi.fn() }));
vi.mock('@/lib/dispatch/requireWarehouseWrite', () => ({ requireWarehouseWrite: vi.fn() }));
vi.mock('@/lib/firebaseAdmin', () => ({ db: {} }));
vi.mock('@/services/logistics/dispatchLinkReissue', () => ({ reissueDriverLink: vi.fn() }));
vi.mock('@/services/logistics/dispatchEnd', () => ({ cancelDispatchSheet: vi.fn(), closeDispatchSheet: vi.fn() }));
vi.mock('@/lib/audit/accessLog', () => ({ writeEvent: vi.fn() }));

describe('배차 수명주기 라우트 4종 (lifecycle.routes)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyUser).mockResolvedValue({
      status: 200,
      uid: 'user_admin',
      userData: { company_code: 'COMP_A', uid: 'user_admin' } as any,
    });
    vi.mocked(requireWarehouseWrite).mockResolvedValue(null);
  });

  const routes = [
    { name: 'reissue', handler: reissuePost },
    { name: 'copy', handler: copyPost },
    { name: 'cancel', handler: cancelPost },
    { name: 'close', handler: closePost },
  ];

  function req(path: string, body?: any) {
    return new NextRequest(`http://localhost${path}`, {
      method: 'POST',
      body: body !== undefined ? JSON.stringify(body) : undefined,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  it('4개 라우트: 401(인증실패)·403(권한부족)·400(ID변형) 시 서비스 미호출 & no-store', async () => {
    for (const r of routes) {
      vi.mocked(verifyUser).mockResolvedValueOnce({ error: '인증 필요', status: 401 });
      const res401 = await r.handler(req(`/api/test`), { params: Promise.resolve({ id: 's1' }) });
      expect(res401.status).toBe(401);
      expect(res401.headers.get('Cache-Control')).toBe('no-store');

      vi.mocked(requireWarehouseWrite).mockResolvedValueOnce(NextResponse.json({ error: '권한 없음' }, { status: 403 }));
      const res403 = await r.handler(req(`/api/test`), { params: Promise.resolve({ id: 's1' }) });
      expect(res403.status).toBe(403);
      expect(res403.headers.get('Cache-Control')).toBe('no-store');

      const res400 = await r.handler(req(`/api/test`), { params: Promise.resolve({ id: 'invalid!id' }) });
      expect(res400.status).toBe(400);
      expect(res400.headers.get('Cache-Control')).toBe('no-store');
    }
    expect(reissueDriverLink).not.toHaveBeenCalled();
    expect(cancelDispatchSheet).not.toHaveBeenCalled();
    expect(closeDispatchSheet).not.toHaveBeenCalled();
  });

  it('reissue: 성공 통과·deps(mode SMS) 전달·402 처리·응답에 link_url/#t= 없음', async () => {
    vi.mocked(reissueDriverLink).mockResolvedValueOnce({ id: 's1', mode: 'SMS', sms: 'SENT' });
    const res200 = await reissuePost(req('/reissue'), { params: Promise.resolve({ id: 's1' }) });
    expect(res200.status).toBe(200);
    const jsonStr200 = await res200.text();
    expect(jsonStr200).not.toContain('link_url');
    expect(jsonStr200).not.toContain('#t=');
    expect(vi.mocked(reissueDriverLink).mock.calls[0][5].mode).toBe('SMS');

    vi.mocked(reissueDriverLink).mockResolvedValueOnce({ id: 's1', mode: 'SMS', sms: 'FAILED', sms_code: 'INSUFFICIENT_COINS' });
    const res402 = await reissuePost(req('/reissue'), { params: Promise.resolve({ id: 's1' }) });
    expect(res402.status).toBe(402);
    const json402 = await res402.json();
    expect(json402.code).toBe('INSUFFICIENT_COINS');
    expect(json402.error).toContain('문자 코인이 부족합니다');
  });

  it('copy: writeEvent 먼저 호출·실패 시 503(서비스 0)·성공 시 link_url 반환', async () => {
    const callOrder: string[] = [];
    vi.mocked(writeEvent).mockImplementationOnce(async () => { callOrder.push('writeEvent'); });
    vi.mocked(reissueDriverLink).mockImplementationOnce(async () => {
      callOrder.push('reissueDriverLink');
      return { id: 's1', mode: 'COPY', link_url: 'https://cobil.kr/driver/enter#t=xyz' };
    });

    const res = await copyPost(req('/copy'), { params: Promise.resolve({ id: 's1' }) });
    expect(res.status).toBe(200);
    expect(callOrder).toEqual(['writeEvent', 'reissueDriverLink']);
    const json = await res.json();
    expect(json.link_url).toBe('https://cobil.kr/driver/enter#t=xyz');

    vi.mocked(writeEvent).mockRejectedValueOnce(new Error('audit db error'));
    const res503 = await copyPost(req('/copy'), { params: Promise.resolve({ id: 's1' }) });
    expect(res503.status).toBe(503);
    const json503 = await res503.json();
    expect(json503.code).toBe('ACCESS_LOG_FAILED');
  });

  it('cancel & close: 성공 시 200 반환 및 일반 에러 시 500 마스킹', async () => {
    vi.mocked(cancelDispatchSheet).mockResolvedValueOnce({ id: 's1', status: 'CANCELED', version: 2 });
    const resCancel = await cancelPost(req('/cancel', { reason: '취소' }), { params: Promise.resolve({ id: 's1' }) });
    expect(resCancel.status).toBe(200);

    vi.mocked(closeDispatchSheet).mockResolvedValueOnce({ id: 's1', status: 'DONE', version: 2, skipped: 1 });
    const resClose = await closePost(req('/close'), { params: Promise.resolve({ id: 's1' }) });
    expect(resClose.status).toBe(200);

    vi.mocked(cancelDispatchSheet).mockRejectedValueOnce(new Error('secret-detail'));
    const res500 = await cancelPost(req('/cancel', { reason: '취소' }), { params: Promise.resolve({ id: 's1' }) });
    expect(res500.status).toBe(500);
    const text500 = await res500.text();
    expect(text500).not.toContain('secret-detail');
  });
});
