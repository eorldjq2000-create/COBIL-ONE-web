import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestToken } from './fixtures/pgr3_0_fixture';
import { initR8Db, cleanupR8Db, countRows, R8Env } from './fixtures/pgr3_8_seed';
import { registerGroupwareService, api, SERVER_KEYS } from './fixtures/pgr3_8_helper';

describe('PGR3-8: 그룹웨어·헬프데스크 대표 문서 흐름 (24·25절)', () => {
  let env: R8Env;
  let tokenA: string;
  let co: string;

  beforeAll(async () => {
    registerGroupwareService();
    env = await initR8Db();
    co = env.seed.companyAId;
    tokenA = await createTestToken(env.seed.userAId);
  });

  afterAll(async () => {
    await cleanupR8Db(env?.testDbName);
  });

  it('서버 공급 열을 생성 본문에 넣으면 400 거부 및 쓰기 0건', async () => {
    const before = await countRows(env, 'doc_document');
    for (const k of SERVER_KEYS) {
      const res = await api.create('doc-documents', {
        token: tokenA,
        companyId: co,
        body: {
          folder_id: env.ids.folder,
          title: '테스트문서',
          [k]: 'illegal_value',
        },
      });
      expect(res.status, k).toBe(400);
    }
    expect(await countRows(env, 'doc_document')).toBe(before);
  });

  it('24절 대표 문서 doc-documents 흐름: 생성 201(document_no) → 목록 → 단건 → 수정 → 전이 → 취소', async () => {
    const createRes = await api.create('doc-documents', {
      token: tokenA,
      companyId: co,
      body: { folder_id: env.ids.folder, title: '보안지침서', current_version: 1 },
    });
    expect(createRes.status).toBe(201);
    expect(createRes.body.document_no).toMatch(/^DOC-2026-\d{8}$/);
    expect(createRes.body.status).toBe('ACTIVE');
    const docId = createRes.body.id;

    const listRes = await api.list('doc-documents', {
      token: tokenA,
      companyId: co,
      search: { folder_id: env.ids.folder },
    });
    expect(listRes.status).toBe(200);
    expect(listRes.body.rows.map((r: any) => r.id)).toContain(docId);

    const oneRes = await api.get('doc-documents', {
      token: tokenA,
      companyId: co,
      id: docId,
    });
    expect(oneRes.status).toBe(200);
    expect(oneRes.body.title).toBe('보안지침서');

    const patchRes = await api.patch('doc-documents', {
      token: tokenA,
      companyId: co,
      id: docId,
      body: { row_version: 1, title: '보안지침서_v2' },
    });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.title).toBe('보안지침서_v2');

    const badTrans = await api.transition('doc-documents', {
      token: tokenA,
      companyId: co,
      id: docId,
      body: { from: 'ACTIVE', to: 'DRAFT' },
    });
    expect(badTrans.status).toBe(400);

    const okTrans = await api.transition('doc-documents', {
      token: tokenA,
      companyId: co,
      id: docId,
      body: { from: 'ACTIVE', to: 'ARCHIVED' },
    });
    expect(okTrans.status).toBe(200);
    expect(okTrans.body.status).toBe('ARCHIVED');

    const cancelRes = await api.cancel('doc-documents', {
      token: tokenA,
      companyId: co,
      id: docId,
      body: { reason: '테스트 문서 폐기' },
    });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.cancel_reason).toBe('테스트 문서 폐기');
  });

  it('25절 대표 문서 helpdesk-tickets 흐름', async () => {
    const res = await api.create('helpdesk-tickets', {
      token: tokenA,
      companyId: co,
      body: {
        ticket_no: 'HT-FLOW-01',
        requester_id: env.seed.memberAId,
        subject: 'VPN 접속 오류',
        priority: 'HIGH',
      },
    });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('OPEN');
    const id = res.body.id;

    const patch = await api.patch('helpdesk-tickets', {
      token: tokenA,
      companyId: co,
      id,
      body: { row_version: 1, priority: 'URGENT' },
    });
    expect(patch.status).toBe(200);

    const bad = await api.transition('helpdesk-tickets', {
      token: tokenA,
      companyId: co,
      id,
      body: { from: 'OPEN', to: 'RESOLVED' },
    });
    expect(bad.status).toBe(400);

    const trans = await api.transition('helpdesk-tickets', {
      token: tokenA,
      companyId: co,
      id,
      body: { from: 'OPEN', to: 'ASSIGNED' },
    });
    expect(trans.status).toBe(200);
    expect(trans.body.status).toBe('ASSIGNED');
  });
});
