import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { initPgr8R3Db, cleanupPgr8R3Db, type Pgr8R3Env } from './fixtures/pgr8_r3_seed';
import { api } from './fixtures/pgr3_8_helper';

describe('PGR8-R3: 게시 후 관리와 댓글 추가 전용 규칙', () => {
  let env: Pgr8R3Env;
  beforeAll(async () => { env = await initPgr8R3Db(); });
  afterAll(async () => { await cleanupPgr8R3Db(env?.testDbName); });
  const opts = () => ({ token: env.tokenA, companyId: env.seed.companyAId });

  async function ticket(ticketNo: string) {
    const res = await api.create('helpdesk-tickets', {
      ...opts(), body: {
        ticket_no: ticketNo, requester_id: env.seed.memberAId,
        subject: '지원 요청', priority: 'HIGH', content: '지원 요청 본문',
      },
    });
    expect(res.status).toBe(201);
    return res.body;
  }

  it('PUBLISHED 게시글의 고정·전사 공지만 토글하고 제목·본문 혼합 수정은 원자적으로 거부한다', async () => {
    const created = await api.create('board-posts', {
      ...opts(), body: {
        board_id: env.ids.boardA, author_id: env.seed.memberAId,
        title: '원본 제목', body: '원본 본문',
      },
    });
    expect(created.status).toBe(201);
    const item = { ...opts(), id: created.body.id };
    const published = await api.transition('board-posts', {
      ...item, body: { from: 'DRAFT', to: 'PUBLISHED' },
    });
    expect(published.status).toBe(200);
    const toggled = await api.patch('board-posts', {
      ...item, body: { row_version: Number(published.body.row_version), is_pinned: true, is_global: true },
    });
    expect(toggled.status).toBe(200);
    expect(toggled.body).toMatchObject({ is_pinned: true, is_global: true, title: '원본 제목', body: '원본 본문' });
    for (const change of [{ title: '변조 제목' }, { body: '변조 본문' }]) {
      const rejected = await api.patch('board-posts', {
        ...item, body: { row_version: Number(toggled.body.row_version), is_pinned: false, ...change },
      });
      expect(rejected.status).toBe(409);
      expect((await api.get('board-posts', item)).body).toEqual(toggled.body);
    }
    const archived = await api.transition('board-posts', {
      ...item, body: { from: 'PUBLISHED', to: 'ARCHIVED' },
    });
    expect(archived.status).toBe(200);
    const rejected = await api.patch('board-posts', {
      ...item, body: { row_version: Number(archived.body.row_version), is_pinned: false },
    });
    expect(rejected.status).toBe(409);
  });

  it('helpdesk-comments: API로 CLOSED가 된 티켓에는 댓글을 생성할 수 없다', async () => {
    const parent = await ticket('R3-CLOSED');
    const states = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];
    for (let i = 1; i < states.length; i++) {
      const moved = await api.transition('helpdesk-tickets', {
        ...opts(), id: parent.id, body: { from: states[i - 1], to: states[i] },
      });
      expect(moved.status).toBe(200);
    }
    const rejected = await api.create('helpdesk-comments', {
      ...opts(), body: { ticket_id: parent.id, author_id: env.seed.memberAId, body: '늦은 댓글' },
    });
    expect(rejected.status).toBe(409);
    const list = await api.list('helpdesk-comments', { ...opts(), search: { ticket_id: parent.id } });
    expect(list.status).toBe(200);
    expect(list.body.rows).toEqual([]);
  });

  it('helpdesk-comments: 열린 티켓에도 댓글 본문 수정과 취소를 금지한다', async () => {
    const parent = await ticket('R3-APPEND');
    const created = await api.create('helpdesk-comments', {
      ...opts(), body: { ticket_id: parent.id, author_id: env.seed.memberAId, body: '기록 보존' },
    });
    expect(created.status).toBe(201);
    const item = { ...opts(), id: created.body.id };
    const patched = await api.patch('helpdesk-comments', {
      ...item, body: { row_version: Number(created.body.row_version), body: '기록 변조' },
    });
    expect(patched.status).toBe(405);
    const cancelled = await api.cancel('helpdesk-comments', { ...item, body: { reason: '삭제 시도' } });
    expect(cancelled.status).toBe(405);
    expect((await api.get('helpdesk-comments', item)).body).toEqual(created.body);
  });

  it.each(['타회사', '취소', '없음'])('helpdesk-comments: %s 부모 티켓에는 생성할 수 없다', async (kind) => {
    let ticketId = randomUUID();
    if (kind === '타회사') {
      const parent = await api.create('helpdesk-tickets', {
        token: env.tokenB, companyId: env.seed.companyBId, body: {
          ticket_no: 'R3-FOREIGN', requester_id: env.seed.memberBId, subject: '타사 요청', priority: 'HIGH',
        },
      });
      expect(parent.status).toBe(201);
      ticketId = parent.body.id;
    } else if (kind === '취소') {
      const parent = await ticket('R3-CANCELLED');
      ticketId = parent.id;
      const cancelled = await api.cancel('helpdesk-tickets', { ...opts(), id: ticketId, body: { reason: '요청 취소' } });
      expect(cancelled.status).toBe(200);
    }
    const rejected = await api.create('helpdesk-comments', {
      ...opts(), body: { ticket_id: ticketId, author_id: env.seed.memberAId, body: '잘못된 부모' },
    });
    expect(rejected.status).toBe(409);
    const list = await api.list('helpdesk-comments', { ...opts(), search: { ticket_id: ticketId } });
    expect(list.status).toBe(200);
    expect(list.body.rows).toEqual([]);
  });
});
