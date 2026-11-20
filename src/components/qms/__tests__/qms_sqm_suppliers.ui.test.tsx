// @vitest-environment jsdom
import React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (k: string) => k }) }));
vi.mock('@/lib/v2/client', () => ({
  v2List: vi.fn(async (resource: string) => {
    if (resource === 'parties') return { rows: [{ id: 'p-1', party_code: 'S-001', legal_name: '한빛부품', trade_name: null }], limit: 100, offset: 0 };
    if (resource === 'quality-inspections') return { rows: [{ id: 'i-1', source_id: 'p-1', status: 'PASSED' }, { id: 'i-2', source_id: 'p-1', status: 'FAILED' }], limit: 200, offset: 0 };
    return { rows: [], limit: 100, offset: 0 };
  }),
}));

import { v2List } from '@/lib/v2/client';
import { QmsSqmTab } from '../tabs/QmsSqmTab';

afterEach(() => {
  cleanup();
  vi.mocked(v2List).mockClear();
});

describe('PGR134 품질 SQM 공급사 조회', () => {
  it('거래처 목록은 서버가 받는 키만 보낸다(party_type 필터 없음)', async () => {
    render(<QmsSqmTab />);
    await waitFor(() => expect(v2List).toHaveBeenCalledTimes(2));
    const partiesCall = vi.mocked(v2List).mock.calls.find((c) => c[0] === 'parties');
    expect(partiesCall?.[1]).toEqual({ limit: 100 });
  });

  it('공급사 이름은 legal_name 으로 보인다', async () => {
    render(<QmsSqmTab />);
    expect(await screen.findByText('한빛부품')).toBeTruthy();
  });
});
