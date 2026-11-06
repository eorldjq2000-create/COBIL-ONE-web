import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import * as jose from 'jose';
import { createFakeServer, createTestDatabase, FakeServerHandle, PgTestContext } from './fixtures/pgr2d_fixtures';
import { POST as postFxCollect } from '../../src/app/api/v2/cron/fx-collect/route';
import { GET as getExchangeRates } from '../../src/app/api/v2/exchange-rates/route';

describe('PGR2D: 환율 수집 및 환율 조회 엔드포인트', () => {
  let ctx: PgTestContext;
  let fakeServer: FakeServerHandle;
  let dbClient: Client;
  let tokenA: string;

  beforeAll(async () => {
    fakeServer = await createFakeServer();
    ctx = await createTestDatabase();
    dbClient = new Client({ ...ctx.adminConfig, database: ctx.testDbName });
    await dbClient.connect();

    // SUSPENDED 회사 1곳 추가 (ACTIVE 2곳 + SUSPENDED 1곳 = 총 3곳)
    const suspendedCompId = crypto.randomUUID();
    await dbClient.query(
      `INSERT INTO app.company (id, company_code, legal_name, status)
       VALUES ($1, $2, $3, 'SUSPENDED')`,
      [suspendedCompId, `CO_SUSP_${Date.now()}`, '정지회사']
    );

    // JWT 설정
    const { publicKey, privateKey } = await jose.generateKeyPair('RS256');
    process.env.AUTH_PUBLIC_KEY_PEM = await jose.exportSPKI(publicKey);
    process.env.SUPABASE_JWT_ISSUER = 'supabase-test';
    process.env.SUPABASE_JWT_AUD = 'authenticated';
    process.env.CRON_SECRET = 'test-cron-secret-1234';
    process.env.KOREAEXIM_API_BASE = fakeServer.url;
    process.env.KOREAEXIM_AUTH_KEY = 'test-exim-key';

    tokenA = await new jose.SignJWT({ email: `${ctx.seed.userAId}@example.com` })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(ctx.seed.userAId)
      .setAudience('authenticated')
      .setIssuer('supabase-test')
      .setExpirationTime('1h')
      .sign(privateKey);
  });

  afterAll(async () => {
    if (dbClient) await dbClient.end();
    if (fakeServer) await fakeServer.close();
    if (ctx) await ctx.cleanup();
  });

  it('환율 수집: 수출입은행 응답 파싱, 단위 환산, 회사별 적재, 중복 방어', async () => {
    fakeServer.setHandler((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify([
          { result: 1, cur_unit: 'USD', deal_bas_r: '1,350.5' },
          { result: 1, cur_unit: 'JPY(100)', deal_bas_r: '905.12' },
          { result: 1, cur_unit: 'KRW', deal_bas_r: '1' },
        ])
      );
    });

    const collectReq1 = new Request('http://localhost/api/v2/cron/fx-collect?date=2026-11-07', {
      method: 'POST',
      headers: { 'x-cron-secret': process.env.CRON_SECRET! },
    });
    const res1 = await postFxCollect(collectReq1);
    expect(res1.status).toBe(200);
    const body1 = await res1.json();
    // ACTIVE 회사 2곳 × 2통화(USD, JPY) = 4행 (KRW 제외, SUSPENDED 회사 제외)
    expect(body1.stored).toBe(4);

    // 같은 날 두 번째 호출 -> 중복 방어로 0행 저장
    const collectReq2 = new Request('http://localhost/api/v2/cron/fx-collect?date=2026-11-07', {
      method: 'POST',
      headers: { 'x-cron-secret': process.env.CRON_SECRET! },
    });
    const res2 = await postFxCollect(collectReq2);
    expect(res2.status).toBe(200);
    const body2 = await res2.json();
    expect(body2.stored).toBe(0);

    // 빈 배열 응답(휴일) -> NO_DATA
    fakeServer.setHandler((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify([]));
    });
    const holidayReq = new Request('http://localhost/api/v2/cron/fx-collect?date=2026-11-08', {
      method: 'POST',
      headers: { 'x-cron-secret': process.env.CRON_SECRET! },
    });
    const holidayRes = await postFxCollect(holidayReq);
    expect(holidayRes.status).toBe(200);
    const holidayBody = await holidayRes.json();
    expect(holidayBody).toEqual({ stored: 0, reason: 'NO_DATA' });

    // result 3 에러 응답 -> 500 오류 및 저장 0
    fakeServer.setHandler((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify([{ result: 3 }]));
    });
    const errReq = new Request('http://localhost/api/v2/cron/fx-collect?date=2026-11-09', {
      method: 'POST',
      headers: { 'x-cron-secret': process.env.CRON_SECRET! },
    });
    const errRes = await postFxCollect(errReq);
    expect(errRes.status).toBe(500);
  });

  it('환율 조회: 3일 전 환율(200), 8일 전 환율(404), 타 회사 격리', async () => {
    // 3일 전 환율 (2026-11-04)을 Company A에 등록
    await dbClient.query(
      `INSERT INTO app.exchange_rate_snapshot (
        company_id, from_currency, to_currency, rate, direction, rate_date, source
       ) VALUES ($1, 'EUR', 'KRW', 1500.0000000000, 'KRW_PER_UNIT', '2026-11-04', 'KOREAEXIM')
       ON CONFLICT DO NOTHING`,
      [ctx.seed.companyAId]
    );

    // 2026-11-07 기준 EUR 조회 -> 3일 전 환율이므로 200 반환
    const query3DaysReq = new Request(
      'http://localhost/api/v2/exchange-rates?currency=EUR&date=2026-11-07',
      {
        headers: {
          authorization: `Bearer ${tokenA}`,
          'x-company-id': ctx.seed.companyAId,
        },
      }
    );
    const query3Res = await getExchangeRates(query3DaysReq);
    expect(query3Res.status).toBe(200);
    const query3Body = await query3Res.json();
    expect(query3Body.currency).toBe('EUR');
    expect(query3Body.rate_date).toBe('2026-11-04');

    // 8일 전 환율 (2026-10-30)만 존재하는 GBP 등록
    await dbClient.query(
      `INSERT INTO app.exchange_rate_snapshot (
        company_id, from_currency, to_currency, rate, direction, rate_date, source
       ) VALUES ($1, 'GBP', 'KRW', 1800.0000000000, 'KRW_PER_UNIT', '2026-10-30', 'KOREAEXIM')
       ON CONFLICT DO NOTHING`,
      [ctx.seed.companyAId]
    );

    // 2026-11-07 기준 GBP 조회 -> 8일 초과로 404 RATE_NOT_FOUND
    const query8DaysReq = new Request(
      'http://localhost/api/v2/exchange-rates?currency=GBP&date=2026-11-07',
      {
        headers: {
          authorization: `Bearer ${tokenA}`,
          'x-company-id': ctx.seed.companyAId,
        },
      }
    );
    const query8Res = await getExchangeRates(query8DaysReq);
    expect(query8Res.status).toBe(404);

    // Company B에만 등록된 CNY 환율 등록
    await dbClient.query(
      `INSERT INTO app.exchange_rate_snapshot (
        company_id, from_currency, to_currency, rate, direction, rate_date, source
       ) VALUES ($1, 'CNY', 'KRW', 200.0000000000, 'KRW_PER_UNIT', '2026-11-06', 'KOREAEXIM')
       ON CONFLICT DO NOTHING`,
      [ctx.seed.companyBId]
    );

    // Company A 계정으로 CNY 조회 -> Company A에는 없으므로 404 반환
    const queryCompAReq = new Request(
      'http://localhost/api/v2/exchange-rates?currency=CNY&date=2026-11-07',
      {
        headers: {
          authorization: `Bearer ${tokenA}`,
          'x-company-id': ctx.seed.companyAId,
        },
      }
    );
    const queryCompARes = await getExchangeRates(queryCompAReq);
    expect(queryCompARes.status).toBe(404);
  });
});
