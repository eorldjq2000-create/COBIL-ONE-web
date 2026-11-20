import { describe, it, expect, vi, beforeEach } from 'vitest';

const { v2List } = vi.hoisted(() => ({ v2List: vi.fn() }));
vi.mock('@/lib/v2/client', () => ({ v2List }));

import { loadJournalInitialData } from './journalInitialData';

// PGR147: 옛 /api/finance/initial-data 대신 v2 목록 3개를 읽어 옛 응답 모양으로 바꾼다.
describe('PGR147 전표 초기 데이터 v2', () => {
  beforeEach(() => { v2List.mockReset(); });

  it('1. 계정(code 정렬·active)·거래처(client_name)·프로젝트(project_name)를 옛 모양으로 바꾼다', async () => {
    v2List.mockImplementation(async (resource: string) => {
      if (resource === 'accounts') return { rows: [
        { id: 'a2', code: '201', name: '미지급금', status: 'ACTIVE' },
        { id: 'a1', code: '101', name: '현금', status: 'ACTIVE' },
      ], limit: 200, offset: 0 };
      if (resource === 'parties') return { rows: [{ id: 'p1', legal_name: '가나상사' }], limit: 200, offset: 0 };
      return { rows: [{ id: 'r1', name: '본사 공사' }], limit: 200, offset: 0 };
    });
    const data = await loadJournalInitialData();
    expect(data.accounts.map((a) => a.code)).toEqual(['101', '201']);
    expect(data.accounts[0].active).toBe(true);
    expect(data.accounts[0].id).toBe('a1');
    expect(data.clients).toEqual([{ id: 'p1', client_name: '가나상사' }]);
    expect(data.projects).toEqual([{ id: 'r1', project_name: '본사 공사' }]);
    expect(v2List).toHaveBeenCalledWith('accounts', { limit: 200, offset: 0, filters: { status: 'ACTIVE' } });
  });

  it('2. 한 쪽이 200행으로 차면 다음 쪽(offset 200)을 더 읽는다', async () => {
    const full = Array.from({ length: 200 }, (_, i) => ({ id: `a${i}`, code: String(1000 + i), name: 'x', status: 'ACTIVE' }));
    v2List.mockImplementation(async (resource: string, params: { offset: number }) => {
      if (resource === 'accounts') {
        return params.offset === 0
          ? { rows: full, limit: 200, offset: 0 }
          : { rows: [{ id: 'last', code: '9999', name: 'y', status: 'ACTIVE' }], limit: 200, offset: 200 };
      }
      return { rows: [], limit: 200, offset: 0 };
    });
    const data = await loadJournalInitialData();
    expect(data.accounts).toHaveLength(201);
    const offsets = v2List.mock.calls.filter((c) => c[0] === 'accounts').map((c) => c[1].offset);
    expect(offsets).toEqual([0, 200]);
  });

  it('3. 목록 하나가 실패하면 오류를 그대로 던진다(호출부 catch 가 처리)', async () => {
    v2List.mockImplementation(async (resource: string) => {
      if (resource === 'parties') throw new Error('401');
      return { rows: [], limit: 200, offset: 0 };
    });
    await expect(loadJournalInitialData()).rejects.toThrow('401');
  });
});
