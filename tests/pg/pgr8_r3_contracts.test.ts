import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api } from './fixtures/pgr3_8_helper';
import { initPgr8R3Db, cleanupPgr8R3Db, type Pgr8R3Env } from './fixtures/pgr8_r3_seed';

describe('PGR8-R3: 새 열 목록 계약과 자원별 회사 격리', () => {
  let env: Pgr8R3Env;
  beforeAll(async () => { env = await initPgr8R3Db(); });
  afterAll(async () => { await cleanupPgr8R3Db(env?.testDbName); });

  it.each(['board-posts', 'helpdesk-tickets', 'helpdesk-comments', 'rental-contracts', 'meetings', 'system-notices'])(
    '%s 생성 열이 목록에 보이고 전사 공지를 포함해 다른 회사에는 보이지 않는다', async (resource) => {
      const own = { token: env.tokenA, companyId: env.seed.companyAId };
      const other = { token: env.tokenB, companyId: env.seed.companyBId };
      let ticketId: string | undefined;
      if (resource === 'helpdesk-comments') {
        const parent = await api.create('helpdesk-tickets', {
          ...own, body: {
            ticket_no: 'R3-LIST-COMMENT', requester_id: env.seed.memberAId, subject: '요청', priority: 'HIGH',
          },
        });
        expect(parent.status).toBe(201);
        ticketId = parent.body.id;
      }
      const cases: Record<string, { body: Record<string, unknown>; columns: string[] }> = {
        'board-posts': {
          body: {
            board_id: env.ids.boardA, author_id: env.seed.memberAId, title: '전사 공지', body: '본문',
            is_pinned: true, is_global: true, author_rank: '부장',
          },
          columns: ['is_pinned', 'is_global', 'author_rank'],
        },
        'helpdesk-tickets': {
          body: {
            ticket_no: 'R3-LIST-TICKET', requester_id: env.seed.memberAId,
            subject: '지원 요청', priority: 'HIGH', content: '장비 점검 요청',
          },
          columns: ['content'],
        },
        'helpdesk-comments': {
          body: { ticket_id: ticketId, author_id: env.seed.memberAId, body: '접수 완료', is_internal: true },
          columns: ['ticket_id', 'author_id', 'body', 'is_internal'],
        },
        'rental-contracts': {
          body: {
            contract_no: 'R3-LIST-RENTAL', party_id: env.seed.partyId, rental_asset_id: env.ids.rentalAssetA,
            starts_on: '2026-11-01', ends_on: '2027-11-01', billing_cycle: 'MONTHLY',
            periodic_amount_krw: '9007199254740993', billing_day: 31,
          },
          columns: ['starts_on', 'ends_on', 'billing_cycle', 'periodic_amount_krw', 'billing_day'],
        },
        meetings: {
          body: { title: '정기 회의', minutes: '회의록 원문' }, columns: ['title', 'minutes'],
        },
        'system-notices': {
          body: {
            title: '시스템 공지', body: '정기 점검', severity: 'WARN',
            starts_at: '2026-11-08T00:00:00.000Z', ends_at: '2026-11-09T00:00:00.000Z',
          },
          columns: ['title', 'body', 'severity', 'starts_at', 'ends_at'],
        },
      };
      const { body, columns } = cases[resource];
      const created = await api.create(resource, { ...own, body });
      expect(created.status).toBe(201);
      const listed = await api.list(resource, own);
      expect(listed.status).toBe(200);
      const row = listed.body.rows.find((item: { id: string }) => item.id === created.body.id);
      expect(row).toBeDefined();
      for (const column of columns) expect(row[column], column).toEqual(created.body[column]);
      if (resource === 'rental-contracts') expect(row.periodic_amount_krw).toBe('9007199254740993');
      const denied = await api.get(resource, { ...other, id: created.body.id });
      expect(denied.status).toBe(404);
      const hidden = await api.list(resource, other);
      expect(hidden.status).toBe(200);
      expect(hidden.body.rows.some((item: { id: string }) => item.id === created.body.id)).toBe(false);
    }
  );

  it('시스템 공지에 허용되지 않은 비밀·개인정보 원문 필드를 저장하지 않는다', async () => {
    const own = { token: env.tokenA, companyId: env.seed.companyAId };
    const before = await api.list('system-notices', own);
    expect(before.status).toBe(200);
    for (const field of ['token', 'email', 'resident_number', 'account_number']) {
      const rejected = await api.create('system-notices', {
        ...own, body: { title: '허용 필드 검사', body: '본문', [field]: 'fixture-private-value' },
      });
      expect(rejected.status).toBe(400);
    }
    expect(await api.list('system-notices', own)).toEqual(before);
  });
});
