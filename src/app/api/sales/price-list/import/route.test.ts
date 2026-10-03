import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const m = vi.hoisted(() => ({ verifyUser: vi.fn(), checkWrite: vi.fn(), preview: vi.fn(), commit: vi.fn() }));

vi.mock('@/lib/api-auth', () => ({ verifyUser: m.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => ({}) }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: m.checkWrite }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: vi.fn() }));
vi.mock('@/services/sales/priceListImport', () => ({ previewImport: m.preview, commitImport: m.commit, IMPORT_MAX_ROWS: 2000 }));

import { POST } from './route';

const send = (fields: Record<string, string | Blob>, name = 'x.xlsx') => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) { if (typeof v === 'string') fd.append(k, v); else fd.append(k, v, name); }
  return POST(new NextRequest('http://x/api/sales/price-list/import', { method: 'POST', body: fd }));
};

describe('POST /api/sales/price-list/import — 입구 검증 (서비스 호출 0회)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.verifyUser.mockResolvedValue({ status: 200, uid: 'u1', userData: { company_code: 'CC1', role: 'staff' } });
    m.checkWrite.mockResolvedValue(true);
  });

  it('쓰기 권한이 없으면 403', async () => {
    m.checkWrite.mockResolvedValue(false);
    expect((await send({ mode: 'preview' })).status).toBe(403);
    expect(m.preview).not.toHaveBeenCalled();
  });

  it('파일 누락 400', async () => {
    expect((await send({ mode: 'preview' })).status).toBe(400);
    expect(m.preview).not.toHaveBeenCalled();
  });

  it('확장자가 맞지 않으면 400', async () => {
    const res = await send({ mode: 'preview', file: new Blob(['hello']) }, 'x.txt');
    expect(res.status).toBe(400);
    expect(m.preview).not.toHaveBeenCalled();
  });

  it('xlsx 확장자지만 매직바이트가 다르면 400', async () => {
    const res = await send({ mode: 'commit', file: new Blob(['not-a-zip-file']) });
    expect(res.status).toBe(400);
    expect(m.commit).not.toHaveBeenCalled();
  });

  it('빈 파일 400', async () => {
    const res = await send({ mode: 'preview', file: new Blob([]) });
    expect(res.status).toBe(400);
    expect(m.preview).not.toHaveBeenCalled();
  });

  it('.xls 파일은 400 거부 (xlsx만 지원)', async () => {
    const res = await send({ mode: 'preview', file: new Blob(['dummy-binary']) }, 'x.xls');
    expect(res.status).toBe(400);
    expect(m.preview).not.toHaveBeenCalled();
  });
});
