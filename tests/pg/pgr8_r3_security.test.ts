import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initPgr8R3Db, cleanupPgr8R3Db, Pgr8R3Env } from './fixtures/pgr8_r3_seed';
import { api } from './fixtures/pgr3_8_helper';
import { initDefaultResources } from '../../src/server/resources';

describe('PGR8-R3: 테넌트 격리 / 상태 전이 가드 / 유효성 검증', () => {
  let env: Pgr8R3Env;

  beforeAll(async () => {
    initDefaultResources();
    env = await initPgr8R3Db();
  });

  afterAll(async () => {
    await cleanupPgr8R3Db(env?.testDbName);
  });

  it('1. 테넌트 격리: Company A에서 생성한 자원은 Company B에서 볼 수 없다', async () => {
    const postRes = await api.create('board-posts', {
      token: env.tokenA,
      companyId: env.seed.companyAId,
      body: {
        board_id: env.ids.boardA,
        author_id: env.seed.memberAId,
        title: 'A사 전용 기밀 공지',
        body: '외부 및 타사 유출 금지',
        is_global: false,
      },
    });
    expect(postRes.status).toBe(201);
    const postId = postRes.body.id;

    // Company B 토큰으로 Company B 컨텍스트에서 단건 조회 시 404
    const getResB = await api.get('board-posts', {
      token: env.tokenB,
      companyId: env.seed.companyBId,
      id: postId,
    });
    expect(getResB.status).toBe(404);

    // Company B 목록에 A사 데이터 미노출
    const listResB = await api.list('board-posts', {
      token: env.tokenB,
      companyId: env.seed.companyBId,
    });
    expect(listResB.status).toBe(200);
    const found = listResB.body.rows.some((r: any) => r.id === postId);
    expect(found).toBe(false);
  });

  it('2. meetings: 회의록 확정(status FINALIZED) 후 수정 금지', async () => {
    const meetingRes = await api.create('meetings', {
      token: env.tokenA,
      companyId: env.seed.companyAId,
      body: {
        calendar_event_id: env.ids.calEventA,
        title: '임원 주간 회의',
        minutes: '임원 회의록 원안',
      },
    });
    expect(meetingRes.status).toBe(201);
    const meetingId = meetingRes.body.id;

    const opts = { token: env.tokenA, companyId: env.seed.companyAId, id: meetingId };
    const skipped = await api.transition('meetings', {
      ...opts, body: { from: 'SCHEDULED', to: 'FINALIZED' },
    });
    expect(skipped.status).toBe(400);
    expect(skipped.body.error.code).toBe('TRANSITION_NOT_ALLOWED');
    const started = await api.transition('meetings', {
      ...opts, body: { from: 'SCHEDULED', to: 'IN_PROGRESS' },
    });
    expect(started.status).toBe(200);
    const finalized = await api.transition('meetings', {
      ...opts, body: { from: 'IN_PROGRESS', to: 'FINALIZED' },
    });
    expect(finalized.status).toBe(200);
    expect(finalized.body.status).toBe('FINALIZED');

    // FINALIZED 상태에서 PATCH 시도 시 409 NOT_EDITABLE 거부
    const patchRes = await api.patch('meetings', {
      token: env.tokenA,
      companyId: env.seed.companyAId,
      id: meetingId,
      body: {
        row_version: Number(finalized.body.row_version),
        title: '수정 시도 제목',
      },
    });
    expect(patchRes.status).toBe(409);
    expect(patchRes.body.error?.code).toBe('NOT_EDITABLE');
    const reopened = await api.transition('meetings', {
      ...opts, body: { from: 'FINALIZED', to: 'IN_PROGRESS' },
    });
    expect(reopened.status).toBe(400);
    expect((await api.get('meetings', opts)).body).toEqual(finalized.body);
  });

  it('3. 스키마 유효성: rental billing_day 범위 및 system-notices severity 검증', async () => {
    // billing_day > 31인 경우 거부
    const invalidRental = await api.create('rental-contracts', {
      token: env.tokenA,
      companyId: env.seed.companyAId,
      body: {
        contract_no: 'RC-INV-001',
        party_id: env.seed.partyId,
        rental_asset_id: env.ids.rentalAssetA,
        starts_on: '2026-02-01',
        billing_cycle: 'MONTHLY',
        periodic_amount_krw: '200000',
        billing_day: 35,
      },
    });
    expect(invalidRental.status).toBe(400);

    // severity가 유효하지 않은 값인 경우 거부
    const invalidNotice = await api.create('system-notices', {
      token: env.tokenA,
      companyId: env.seed.companyAId,
      body: {
        title: '테스트 공지',
        body: '본문',
        severity: 'UNKNOWN_SEVERITY',
      },
    });
    expect(invalidNotice.status).toBe(400);
  });
});
