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
    process.env.PG_OPERATOR_URL = 'postgres://cobil_admin:secret@pg.corp:5432/cobil_prod';

    const pool = getAdminPool();
    expect(pool).toBeDefined();
    expect(mockPoolConstructor).toHaveBeenCalledWith({
      connectionString: 'postgres://cobil_admin:secret@pg.corp:5432/cobil_prod',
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
});
