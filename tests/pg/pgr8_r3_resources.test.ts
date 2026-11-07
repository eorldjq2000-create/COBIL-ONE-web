import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initPgr8R3Db, cleanupPgr8R3Db, Pgr8R3Env } from './fixtures/pgr8_r3_seed';
import { api } from './fixtures/pgr3_8_helper';
import { initDefaultResources } from '../../src/server/resources';

describe('PGR8-R3: 그룹웨어 자원 및 새 열 생성/목록/수정 검증', () => {
  let env: Pgr8R3Env;

  beforeAll(async () => {
    initDefaultResources();
    env = await initPgr8R3Db();
  });

  afterAll(async () => {
    await cleanupPgr8R3Db(env?.testDbName);
  });

  it('1. board-posts: is_pinned, is_global, author_rank 열 생성 및 수정 확인', async () => {
    const postPayload = {
      board_id: env.ids.boardA,
      author_id: env.seed.memberAId,
      title: '공지사항 테스트',
      body: '공지사항 본문 내용',
      is_pinned: true,
      is_global: true,
      author_rank: '부장',
    };
    const createRes = await api.create('board-posts', {
      token: env.tokenA,
      companyId: env.seed.companyAId,
      body: postPayload,
    });
    expect(createRes.status).toBe(201);
    expect(createRes.body.is_pinned).toBe(true);
    expect(createRes.body.is_global).toBe(true);
    expect(createRes.body.author_rank).toBe('부장');
    const postId = createRes.body.id;
    const patchRes = await api.patch('board-posts', {
      token: env.tokenA,
      companyId: env.seed.companyAId,
      id: postId,
      body: {
        row_version: Number(createRes.body.row_version),
        is_pinned: false,
        is_global: false,
        title: '수정된 공지 제목',
        body: '수정된 공지 본문',
      },
    });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.is_pinned).toBe(false);
    expect(patchRes.body.is_global).toBe(false);
    expect(patchRes.body.title).toBe('수정된 공지 제목');
    const listRes = await api.list('board-posts', {
      token: env.tokenA,
      companyId: env.seed.companyAId,
    });
    expect(listRes.status).toBe(200);
    const item = listRes.body.rows.find((r: any) => r.id === postId);
    expect(item).toBeDefined();
    expect(item.is_pinned).toBe(false);
    expect(item.is_global).toBe(false);
    expect(item.author_rank).toBe('부장');
  });

  it('2. helpdesk-tickets & helpdesk-comments: content 열 및 답변 작성 확인', async () => {
    const ticketRes = await api.create('helpdesk-tickets', {
      token: env.tokenA,
      companyId: env.seed.companyAId,
      body: {
        ticket_no: 'TKT-PGR8-001',
        requester_id: env.seed.memberAId,
        subject: 'PC 모니터 화면 불량',
        priority: 'HIGH',
        content: '모니터 전원이 들어오지 않고 깜빡입니다.',
      },
    });
    expect(ticketRes.status).toBe(201);
    expect(ticketRes.body.content).toBe('모니터 전원이 들어오지 않고 깜빡입니다.');
    const ticketId = ticketRes.body.id;
    const patchRes = await api.patch('helpdesk-tickets', {
      token: env.tokenA,
      companyId: env.seed.companyAId,
      id: ticketId,
      body: {
        row_version: Number(ticketRes.body.row_version),
        content: '모니터 전원 케이블도 함께 점검 부탁드립니다.',
      },
    });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.content).toBe('모니터 전원 케이블도 함께 점검 부탁드립니다.');
    const commentRes = await api.create('helpdesk-comments', {
      token: env.tokenA,
      companyId: env.seed.companyAId,
      body: {
        ticket_id: ticketId,
        author_id: env.seed.memberAId,
        body: '담당 기사 배정하여 금일 중 방문 점검하겠습니다.',
        is_internal: false,
      },
    });
    expect(commentRes.status).toBe(201);
    expect(commentRes.body.body).toBe('담당 기사 배정하여 금일 중 방문 점검하겠습니다.');
    const listComments = await api.list('helpdesk-comments', {
      token: env.tokenA,
      companyId: env.seed.companyAId,
      search: { ticket_id: ticketId },
    });
    expect(listComments.status).toBe(200);
    expect(listComments.body.rows.length).toBeGreaterThanOrEqual(1);
  });

  it('3. rental-contracts: billing_day 열 추가 및 수정 확인', async () => {
    const rentalRes = await api.create('rental-contracts', {
      token: env.tokenA,
      companyId: env.seed.companyAId,
      body: {
        contract_no: 'RC-PGR8-001',
        party_id: env.seed.partyId,
        rental_asset_id: env.ids.rentalAssetA,
        starts_on: '2026-02-01',
        billing_cycle: 'MONTHLY',
        periodic_amount_krw: '250000',
        billing_day: 25,
      },
    });
    expect(rentalRes.status).toBe(201);
    expect(rentalRes.body.billing_day).toBe(25);
    const contractId = rentalRes.body.id;
    const patchRes = await api.patch('rental-contracts', {
      token: env.tokenA,
      companyId: env.seed.companyAId,
      id: contractId,
      body: {
        row_version: Number(rentalRes.body.row_version),
        billing_day: 15,
      },
    });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.billing_day).toBe(15);
  });

  it('4. meetings: readOnly 해제 후 생성 및 회의록 수정 확인', async () => {
    const meetingRes = await api.create('meetings', {
      token: env.tokenA,
      companyId: env.seed.companyAId,
      body: {
        calendar_event_id: env.ids.calEventA,
        title: '신규 프로젝트 킥오프 회의',
        minutes: '프로젝트 범위 및 일정 논의',
      },
    });
    expect(meetingRes.status).toBe(201);
    expect(meetingRes.body.title).toBe('신규 프로젝트 킥오프 회의');
    const meetingId = meetingRes.body.id;
    const patchRes = await api.patch('meetings', {
      token: env.tokenA,
      companyId: env.seed.companyAId,
      id: meetingId,
      body: {
        row_version: Number(meetingRes.body.row_version),
        title: '신규 프로젝트 킥오프 회의 (수정)',
        minutes: '1차 마일스톤 날짜 2026-12-01 확정',
      },
    });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.minutes).toBe('1차 마일스톤 날짜 2026-12-01 확정');
  });

  it('5. system-notices: 회사 전역 시스템 공지 자원 생성 및 수정 확인', async () => {
    const noticeRes = await api.create('system-notices', {
      token: env.tokenA,
      companyId: env.seed.companyAId,
      body: {
        title: 'ERP 시스템 정기 보안 패치 안내',
        body: '2026-11-10 02:00~04:00 점검 예정입니다.',
        severity: 'CRITICAL',
      },
    });
    expect(noticeRes.status).toBe(201);
    expect(noticeRes.body.severity).toBe('CRITICAL');
    const noticeId = noticeRes.body.id;
    const patchRes = await api.patch('system-notices', {
      token: env.tokenA,
      companyId: env.seed.companyAId,
      id: noticeId,
      body: {
        row_version: Number(noticeRes.body.row_version),
        severity: 'INFO',
        body: '점검 시간이 01:00~03:00으로 변경되었습니다.',
      },
    });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.severity).toBe('INFO');
  });
});
