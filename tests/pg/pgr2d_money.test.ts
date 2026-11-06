import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { convertToKrw, readFxRounding, DEFAULT_FX_ROUNDING } from '../../src/server/finance/money';
import { createTestDatabase, PgTestContext } from './fixtures/pgr2d_fixtures';

describe('PGR2D: 원화 환산 및 회사 환율 반올림 설정 조회', () => {
  let ctx: PgTestContext;
  let dbClient: Client;

  beforeAll(async () => {
    ctx = await createTestDatabase();
    dbClient = new Client({ ...ctx.adminConfig, database: ctx.testDbName });
    await dbClient.connect();
  });

  afterAll(async () => {
    if (dbClient) await dbClient.end();
    if (ctx) await ctx.cleanup();
  });

  it('환산 연산: BigInt 정밀 계산 및 반올림 모드 검증', () => {
    // 1. '100.00' × '1350.5' ROUND → 135050n
    expect(convertToKrw('100.00', '1350.5', 'ROUND')).toBe(135050n);

    // 2. '0.0001' × '9.0512' → 0n(ROUND), CEIL → 1n
    expect(convertToKrw('0.0001', '9.0512', 'ROUND')).toBe(0n);
    expect(convertToKrw('0.0001', '9.0512', 'CEIL')).toBe(1n);

    // 3. '-1.5' × '1' ROUND → -2n (음수 절댓값 기준 대칭 반올림)
    expect(convertToKrw('-1.5', '1', 'ROUND')).toBe(-2n);

    // 4. FLOOR 모드 추가 검증
    expect(convertToKrw('1.9', '1', 'FLOOR')).toBe(1n);
    expect(convertToKrw('-1.9', '1', 'FLOOR')).toBe(-1n);
  });

  it('형식 위반 검증: 1e5, 1.23456, 빈 문자열 등 검증 실패', () => {
    // 지수 표기법 차단
    expect(() => convertToKrw('1e5', '1350.5', 'ROUND')).toThrow(/INVALID_FORMAT/);

    // 소수점 4자리 초과(5자리) 차단
    expect(() => convertToKrw('1.23456', '1350.5', 'ROUND')).toThrow(/INVALID_FORMAT/);

    // 빈 문자열 차단
    expect(() => convertToKrw('', '1350.5', 'ROUND')).toThrow(/INVALID_FORMAT/);

    // 환율 소수점 10자리 초과(11자리) 차단
    expect(() => convertToKrw('100', '1350.12345678901', 'ROUND')).toThrow(/INVALID_FORMAT/);
  });

  it('회사 설정 조회: 설정 부재 시 ROUND 기본값, BANKER 시 에러, 유효값 조회', async () => {
    const testCompId = crypto.randomUUID();
    await dbClient.query(
      `INSERT INTO app.company (id, company_code, legal_name, status)
       VALUES ($1, $2, $3, 'ACTIVE')`,
      [testCompId, `CO_SETTING_${Date.now()}`, '설정테스트회사']
    );

    // 1. 설정 행이 없을 때 -> DEFAULT_FX_ROUNDING ('ROUND')
    expect(DEFAULT_FX_ROUNDING).toBe('ROUND');
    const defaultMode = await readFxRounding(dbClient, testCompId);
    expect(defaultMode).toBe('ROUND');

    // 2. 유효한 설정('FLOOR', 'CEIL') 등록 시 해당 값 반환
    await dbClient.query(
      `INSERT INTO app.company_setting (
        id, company_id, setting_key, value, effective_from
       ) VALUES ($1, $2, 'fx_rounding', '"FLOOR"', clock_timestamp() - interval '1 hour')`,
      [crypto.randomUUID(), testCompId]
    );
    const floorMode = await readFxRounding(dbClient, testCompId);
    expect(floorMode).toBe('FLOOR');

    // 3. 잘못된 설정('BANKER') 등록 시 에러 발생 (조용히 기본값으로 떨어지지 않음)
    await dbClient.query(
      `INSERT INTO app.company_setting (
        id, company_id, setting_key, value, effective_from
       ) VALUES ($1, $2, 'fx_rounding', '"BANKER"', clock_timestamp())`,
      [crypto.randomUUID(), testCompId]
    );
    await expect(readFxRounding(dbClient, testCompId)).rejects.toThrow(/INVALID_FX_ROUNDING/);
  });
});
