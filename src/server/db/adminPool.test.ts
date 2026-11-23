import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockPoolEnd = vi.fn().mockResolvedValue(undefined);
const mockPoolInstances: any[] = [];
const mockPoolConstructor = vi.fn();

vi.mock('pg', () => {
  return {
    Pool: class MockPool {
      config: any;
      end = mockPoolEnd;
      constructor(config: any) {
        this.config = config;
        mockPoolConstructor(config);
        mockPoolInstances.push(this);
      }
    },
  };
});

import { getAdminPool, setAdminPool, closeAdminPool, DEFAULT_ADMIN_CONFIG } from './adminPool';

describe('adminPool', () => {
  const originalEnv = { ...process.env };

  beforeEach(async () => {
    await closeAdminPool();
    vi.clearAllMocks();
    mockPoolInstances.length = 0;
    process.env = { ...originalEnv };
    delete process.env.PG_OPERATOR_URL;
    delete process.env.PG_APP_URL;
  });

  afterEach(async () => {
    await closeAdminPool();
    process.env = originalEnv;
  });

  it('(g) production + 환경변수 없음 -> getAdminPool() throws fail closed error', () => {
    (process.env as any).NODE_ENV = 'production';
    delete process.env.PG_OPERATOR_URL;

    expect(() => getAdminPool()).toThrow('PG_OPERATOR_URL 환경변수가 설정되지 않았습니다 (관리자 전용 DB 계정 필요)');
  });

  it('(h) PG_OPERATOR_URL이 있으면 그 문자열로 Pool 생성', () => {
    (process.env as any).NODE_ENV = 'production';
    process.env.PG_OPERATOR_URL = 'postgres://cobil_operator@pg.corp:5432/cobil_prod';

    const pool = getAdminPool();
    expect(pool).toBeDefined();
    expect(mockPoolConstructor).toHaveBeenCalledWith({
      connectionString: 'postgres://cobil_operator@pg.corp:5432/cobil_prod',
      max: 10,
    });
  });

  it('(i) PG_APP_URL만 있어도 getAdminPool은 그 값을 쓰지 않고 cobil_admin 기본값을 사용', () => {
    (process.env as any).NODE_ENV = 'development';
    process.env.PG_APP_URL = 'postgres://cobil_app:secret@localhost:5432/cobil_app_db';
    delete process.env.PG_OPERATOR_URL;

    const pool = getAdminPool();
    expect(pool).toBeDefined();
    expect(mockPoolConstructor).toHaveBeenCalledWith(DEFAULT_ADMIN_CONFIG);
    expect(DEFAULT_ADMIN_CONFIG.user).toBe('cobil_admin');
  });

  it('(j) closeAdminPool 후 다시 만들 수 있다', async () => {
    (process.env as any).NODE_ENV = 'development';
    const firstPool = getAdminPool();
    expect(firstPool).toBeDefined();
    expect(mockPoolInstances.length).toBe(1);

    await closeAdminPool();
    expect(mockPoolEnd).toHaveBeenCalled();

    const secondPool = getAdminPool();
    expect(secondPool).toBeDefined();
    expect(mockPoolInstances.length).toBe(2);
    expect(secondPool).not.toBe(firstPool);
  });

  it('(k) production + cobil_app 계정 주소 -> 관리자 전용 계정이 아니라서 시작하지 않는다', () => {
    (process.env as any).NODE_ENV = 'production';
    process.env.PG_OPERATOR_URL = 'postgres://cobil_app@pg.corp:5432/cobil_prod';

    expect(() => getAdminPool()).toThrow('PG_OPERATOR_URL 은 관리자 앱 전용 계정(cobil_operator)이어야 합니다');
    expect(mockPoolConstructor).not.toHaveBeenCalled();
  });

  it('(l) production + Supabase 풀러의 postgres 계정 주소 -> 시작하지 않는다', () => {
    (process.env as any).NODE_ENV = 'production';
    process.env.PG_OPERATOR_URL = 'postgres://postgres.abcdefghijklmnop@aws-1.pooler.example.com:5432/postgres';

    expect(() => getAdminPool()).toThrow('PG_OPERATOR_URL 은 관리자 앱 전용 계정(cobil_operator)이어야 합니다');
    expect(mockPoolConstructor).not.toHaveBeenCalled();
  });

  it('(m) production + Supabase 풀러의 cobil_operator 계정 주소 -> 그 문자열로 Pool 생성', () => {
    (process.env as any).NODE_ENV = 'production';
    process.env.PG_OPERATOR_URL = 'postgres://cobil_operator.abcdefghijklmnop@aws-1.pooler.example.com:5432/postgres';

    const pool = getAdminPool();
    expect(pool).toBeDefined();
    expect(mockPoolConstructor).toHaveBeenCalledWith({
      connectionString: 'postgres://cobil_operator.abcdefghijklmnop@aws-1.pooler.example.com:5432/postgres',
      max: 10,
    });
  });

  it('(n) production + 주소 형식이 아닌 값 -> 시작하지 않는다', () => {
    (process.env as any).NODE_ENV = 'production';
    process.env.PG_OPERATOR_URL = 'cobil_operator';

    expect(() => getAdminPool()).toThrow('PG_OPERATOR_URL 은 관리자 앱 전용 계정(cobil_operator)이어야 합니다');
    expect(mockPoolConstructor).not.toHaveBeenCalled();
  });

  it('(o) production + cobil_admin 계정 주소 -> 로그인할 수 없는 권한 묶음 역할이라 시작하지 않는다', () => {
    (process.env as any).NODE_ENV = 'production';
    process.env.PG_OPERATOR_URL = 'postgres://cobil_admin@pg.corp:5432/cobil_prod';

    expect(() => getAdminPool()).toThrow('PG_OPERATOR_URL 은 관리자 앱 전용 계정(cobil_operator)이어야 합니다');
    expect(mockPoolConstructor).not.toHaveBeenCalled();
  });

  it('(p) development 에서는 계정 이름을 검사하지 않고 PG_OPERATOR_URL 로 Pool 생성', () => {
    (process.env as any).NODE_ENV = 'development';
    process.env.PG_OPERATOR_URL = 'postgres://postgres@localhost:5432/cobil_dev';

    const pool = getAdminPool();
    expect(pool).toBeDefined();
    expect(mockPoolConstructor).toHaveBeenCalledWith({
      connectionString: 'postgres://postgres@localhost:5432/cobil_dev',
      max: 10,
    });
  });
});
