import { describe, it, expect } from 'vitest';
import {
  calculateDirtyAssignments,
  revertAssignments,
} from './useStaffModuleSeats';
import type { ModuleId } from '@/lib/billing/seatTypes';

describe('useStaffModuleSeats - 변경분 계산 및 409 원복', () => {
  it('변경분 계산: 변경된 직원의 모듈만 dirtyAssignments 에 포함', () => {
    const initialMap: Record<string, ModuleId[]> = {
      user1: ['sales', 'finance'],
      user2: ['production'],
      user3: ['sales', 'hr'],
    };

    const currentMap: Record<string, ModuleId[]> = {
      user1: ['sales'], // 변경됨: finance 제거
      user2: ['production'], // 변경 없음
      user3: ['hr', 'sales'], // 순서만 다르고 내용은 동일 -> 변경 없음
    };

    const dirty = calculateDirtyAssignments(initialMap, currentMap);

    expect(Object.keys(dirty)).toEqual(['user1']);
    expect(dirty.user1).toEqual(['sales']);
    expect(dirty.user2).toBeUndefined();
    expect(dirty.user3).toBeUndefined();
  });

  it('변경분 계산: 아무런 변경이 없으면 빈 객체 반환', () => {
    const initialMap: Record<string, ModuleId[]> = {
      user1: ['sales'],
    };
    const currentMap: Record<string, ModuleId[]> = {
      user1: ['sales'],
    };

    const dirty = calculateDirtyAssignments(initialMap, currentMap);
    expect(dirty).toEqual({});
  });

  it('409 원복: 409 MODULE_SEAT_LIMIT 발생 시 초기 배정 상태로 완전 복원', () => {
    const initialMap: Record<string, ModuleId[]> = {
      user1: ['sales', 'finance'],
      user2: ['sales'],
    };

    // 사용자가 user2 에 finance 를 추가하여 한도 초과 시도
    let currentMap: Record<string, ModuleId[]> = {
      user1: ['sales', 'finance'],
      user2: ['sales', 'finance'],
    };

    const dirty = calculateDirtyAssignments(initialMap, currentMap);
    expect(dirty.user2).toEqual(['sales', 'finance']);

    // 서버가 409 MODULE_SEAT_LIMIT 를 반환했다고 가정한 원복 처리
    const serverResponse = {
      status: 409,
      code: 'MODULE_SEAT_LIMIT',
      module: 'finance',
      limit: 2,
      used: 3,
    };

    if (serverResponse.status === 409 && serverResponse.code === 'MODULE_SEAT_LIMIT') {
      currentMap = revertAssignments(initialMap);
    }

    // 초기 상태로 원복 확인
    expect(currentMap).toEqual(initialMap);
    expect(calculateDirtyAssignments(initialMap, currentMap)).toEqual({});
  });
});
