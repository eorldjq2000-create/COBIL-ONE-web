import { describe, it, expect, beforeEach } from 'vitest';
import { z } from 'zod';
import {
  registerResources,
  getResource,
  clearRegistry,
  getAllResources,
} from '../../src/server/resources/registry';
import type { ResourceDef } from '../../src/server/resources/types';

describe('PGR3-0: Resource Registry', () => {
  beforeEach(() => {
    clearRegistry();
  });

  const dummyDef: ResourceDef = {
    name: 'test-items',
    table: 'test_item',
    resourceType: 'test_item',
    createSchema: z.object({ code: z.string() }),
    listColumns: ['code'],
  };

  it('자원을 등록하고 이름으로 조회할 수 있다', () => {
    registerResources([dummyDef]);
    const retrieved = getResource('test-items');
    expect(retrieved).not.toBeNull();
    expect(retrieved?.table).toBe('test_item');
    expect(getAllResources()).toHaveLength(1);
  });

  it('존재하지 않는 자원은 null을 반환한다', () => {
    const retrieved = getResource('non-existent');
    expect(retrieved).toBeNull();
  });

  it('같은 객체 재등록은 허용하고 같은 이름의 다른 객체는 거부한다', () => {
    registerResources([dummyDef]);
    expect(() => registerResources([dummyDef])).not.toThrow();
    expect(getResource(dummyDef.name)).toBe(dummyDef);
    expect(() => registerResources([{ ...dummyDef }])).toThrow(
      /이미 등록된 자원 이름/
    );
  });

  it('규격에 맞지 않는 자원 이름 등록 시 에러를 던진다', () => {
    const invalidDef: ResourceDef = {
      ...dummyDef,
      name: 'Invalid_Name!',
    };
    expect(() => registerResources([invalidDef])).toThrow(
      /올바르지 않은 자원 이름/
    );
  });

  it('숫자로 시작하거나 대문자가 포함된 자원 이름은 거부된다', () => {
    expect(() =>
      registerResources([{ ...dummyDef, name: '123items' }])
    ).toThrow();
    expect(() =>
      registerResources([{ ...dummyDef, name: 'TestItems' }])
    ).toThrow();
  });
});
