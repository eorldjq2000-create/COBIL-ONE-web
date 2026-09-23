import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { isAuthorizedCron } from './cronAuth';

describe('isAuthorizedCron', () => {
  const originalEnv = { ...process.env };
  const TEST_SECRET = 'super-secret-cron-token-12345';

  beforeEach(() => {
    process.env.CRON_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('올바른 Bearer 토큰이 전달되면 true를 반환해야 한다', () => {
    const req = new Request('http://localhost/api/cron/test', {
      headers: {
        authorization: `Bearer ${TEST_SECRET}`,
      },
    });
    expect(isAuthorizedCron(req)).toBe(true);
  });

  it('대문자 Authorization 헤더로 올바른 Bearer 토큰이 전달되어도 true를 반환해야 한다', () => {
    const req = new Request('http://localhost/api/cron/test', {
      headers: {
        Authorization: `Bearer ${TEST_SECRET}`,
      },
    });
    expect(isAuthorizedCron(req)).toBe(true);
  });

  it('CRON_SECRET 환경변수가 설정되지 않은 경우 false를 반환해야 한다 (fail-closed)', () => {
    delete process.env.CRON_SECRET;
    const req = new Request('http://localhost/api/cron/test', {
      headers: {
        authorization: `Bearer ${TEST_SECRET}`,
      },
    });
    expect(isAuthorizedCron(req)).toBe(false);
  });

  it('CRON_SECRET이 빈 문자열인 경우 false를 반환해야 한다', () => {
    process.env.CRON_SECRET = '';
    const req = new Request('http://localhost/api/cron/test', {
      headers: {
        authorization: 'Bearer ',
      },
    });
    expect(isAuthorizedCron(req)).toBe(false);
  });

  it('CRON_SECRET이 공백인 경우 false를 반환해야 한다', () => {
    process.env.CRON_SECRET = '   ';
    const req = new Request('http://localhost/api/cron/test', {
      headers: {
        authorization: 'Bearer    ',
      },
    });
    expect(isAuthorizedCron(req)).toBe(false);
  });

  it('CRON_SECRET이 없을 때 Bearer undefined 헤더가 전달되어도 false를 반환해야 한다 (SEC-8a 핵심 방어)', () => {
    delete process.env.CRON_SECRET;
    const req = new Request('http://localhost/api/cron/test', {
      headers: {
        authorization: 'Bearer undefined',
      },
    });
    expect(isAuthorizedCron(req)).toBe(false);
  });

  it('Authorization 헤더가 누락된 경우 false를 반환해야 한다', () => {
    const req = new Request('http://localhost/api/cron/test');
    expect(isAuthorizedCron(req)).toBe(false);
  });

  it('Bearer 접두사 뒤 토큰이 비어 있는 경우 false를 반환해야 한다', () => {
    const req = new Request('http://localhost/api/cron/test', {
      headers: {
        authorization: 'Bearer ',
      },
    });
    expect(isAuthorizedCron(req)).toBe(false);
  });

  it('스킴이 Bearer가 아닌 경우 (예: Basic) false를 반환해야 한다', () => {
    const req = new Request('http://localhost/api/cron/test', {
      headers: {
        authorization: `Basic ${TEST_SECRET}`,
      },
    });
    expect(isAuthorizedCron(req)).toBe(false);
  });

  it('토큰의 길이가 CRON_SECRET과 다른 경우 false를 반환해야 한다', () => {
    const reqShorter = new Request('http://localhost/api/cron/test', {
      headers: {
        authorization: 'Bearer short',
      },
    });
    expect(isAuthorizedCron(reqShorter)).toBe(false);

    const reqLonger = new Request('http://localhost/api/cron/test', {
      headers: {
        authorization: `Bearer ${TEST_SECRET}_extra_length`,
      },
    });
    expect(isAuthorizedCron(reqLonger)).toBe(false);
  });

  it('토큰 길이가 같지만 내용이 일치하지 않는 경우 false를 반환해야 한다', () => {
    const differentSecret = TEST_SECRET.slice(0, -1) + 'X';
    const req = new Request('http://localhost/api/cron/test', {
      headers: {
        authorization: `Bearer ${differentSecret}`,
      },
    });
    expect(isAuthorizedCron(req)).toBe(false);
  });
});
