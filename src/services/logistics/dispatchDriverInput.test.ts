import { describe, it, expect } from 'vitest';
import { parseDriverInput, resolveDriver } from './dispatchDriverInput';

describe('parseDriverInput', () => {
  it('driver_id와 driver 동시 전달 시 400 DRIVER_INPUT_CONFLICT', () => {
    expect(() =>
      parseDriverInput({
        driver_id: 'drv1',
        driver: { name: '김기사', phone: '01012345678', save: false },
      })
    ).toThrowError(expect.objectContaining({ status: 400, code: 'DRIVER_INPUT_CONFLICT' }));
  });

  it('driver_id 변형 5종 (\'\', \'a/b\', 65자, 숫자 타입, null) 시 400 DRIVER_ID_INVALID', () => {
    const badIds = ['', 'a/b', 'a'.repeat(65), 12345, null];
    for (const bad of badIds) {
      expect(() => parseDriverInput({ driver_id: bad })).toThrowError(
        expect.objectContaining({ status: 400, code: 'DRIVER_ID_INVALID' })
      );
    }
  });

  it('이름 경계 (0자, 1자, 30자, 31자, 공백만)', () => {
    const valid1 = parseDriverInput({ driver: { name: '김', phone: '01012345678' } });
    expect(valid1).toEqual({ source: 'NEW', name: '김', phone: '01012345678', save: false });

    const name30 = '가'.repeat(30);
    const valid30 = parseDriverInput({ driver: { name: name30, phone: '01012345678' } });
    expect(valid30).toEqual({ source: 'NEW', name: name30, phone: '01012345678', save: false });

    const badNames = ['', '   ', '가'.repeat(31)];
    for (const bad of badNames) {
      expect(() =>
        parseDriverInput({ driver: { name: bad, phone: '01012345678' } })
      ).toThrowError(expect.objectContaining({ status: 400, code: 'DRIVER_NAME_INVALID' }));
    }
  });

  it('전화번호 변형 정규화 및 거부 3종', () => {
    const variants = ['010-1234-5678', '01012345678', ' 010 1234 5678 '];
    for (const v of variants) {
      const res = parseDriverInput({ driver: { name: '홍길동', phone: v } });
      expect(res).toEqual({ source: 'NEW', name: '홍길동', phone: '01012345678', save: false });
    }

    const invalidPhones = ['0212345678', '+821012345678', '010123'];
    for (const bad of invalidPhones) {
      expect(() =>
        parseDriverInput({ driver: { name: '홍길동', phone: bad } })
      ).toThrowError(expect.objectContaining({ status: 400 }));
    }
  });

  it('알 수 없는 키 포함 시 400 UNKNOWN_FIELD 및 save: "true"는 false로 처리', () => {
    expect(() =>
      parseDriverInput({ driver: { name: '홍', phone: '01012345678', extra: 1 } })
    ).toThrowError(expect.objectContaining({ status: 400, code: 'UNKNOWN_FIELD' }));

    const res = parseDriverInput({ driver: { name: '홍', phone: '01012345678', save: 'true' as any } });
    expect(res).toEqual({ source: 'NEW', name: '홍', phone: '01012345678', save: false });
  });
});

describe('resolveDriver', () => {
  const actor = { uid: 'u1', userData: { company_code: 'c1', branch_code: 'B1' } };
  const nowDate = new Date('2026-10-10T10:00:00Z');

  it('ID 기사 문서 없음 404, 권한 없음 404, 비활성 409', () => {
    const parsed = { source: 'ID' as const, driver_id: 'd1' };
    expect(() =>
      resolveDriver(parsed, {
        driverSnap: { exists: false },
        sheet: {},
        switchOn: false,
        actor,
        newDriverRef: null,
        nowDate,
      })
    ).toThrowError(expect.objectContaining({ status: 404, code: 'DRIVER_NOT_FOUND' }));

    expect(() =>
      resolveDriver(parsed, {
        driverSnap: { exists: true, data: () => ({ branch_uid: 'OTHER' }) },
        sheet: {},
        switchOn: true,
        actor: { uid: 'u1', userData: { role: 'user', branch_uid: 'MY' } },
        newDriverRef: null,
        nowDate,
      })
    ).toThrowError(expect.objectContaining({ status: 404, code: 'DRIVER_NOT_FOUND' }));

    expect(() =>
      resolveDriver(parsed, {
        driverSnap: { exists: true, data: () => ({ is_active: false }) },
        sheet: {},
        switchOn: false,
        actor,
        newDriverRef: null,
        nowDate,
      })
    ).toThrowError(expect.objectContaining({ status: 409, code: 'DRIVER_INACTIVE' }));
  });

  it('SHEET 모드에서 배차표 기사 정보 누락 시 400 DRIVER_REQUIRED', () => {
    const parsed = { source: 'SHEET' as const };
    expect(() =>
      resolveDriver(parsed, {
        driverSnap: null,
        sheet: { driver_snapshot: { name: '', phone: '' } },
        switchOn: false,
        actor,
        newDriverRef: null,
        nowDate,
      })
    ).toThrowError(expect.objectContaining({ status: 400, code: 'DRIVER_REQUIRED' }));
  });

  it('NEW save:true 시 Drivers 문서 모양(키 집합 정확)과 용차/자차 vendor_name', () => {
    const parsed = { source: 'NEW' as const, name: '이순신', phone: '01099998888', save: true };
    const fakeRef = { id: 'auto_drv_1' };

    // 용차인 경우
    const hiredRes = resolveDriver(parsed, {
      driverSnap: null,
      sheet: { vehicle_snapshot: { ownership: 'HIRED', vendor_name: '대한운송' } },
      switchOn: false,
      actor,
      newDriverRef: fakeRef,
      nowDate,
    });
    expect(hiredRes.driver_id).toBe('auto_drv_1');
    expect(hiredRes.create).not.toBeNull();
    expect(Object.keys(hiredRes.create!.data).sort()).toEqual([
      'branch_uid', 'created_at', 'created_by', 'deactivated_at', 'id',
      'is_active', 'name', 'phone', 'updated_at', 'updated_by', 'user_uid', 'vendor_name'
    ].sort());
    expect(hiredRes.create!.data.vendor_name).toBe('대한운송');

    // 자차인 경우
    const ownRes = resolveDriver(parsed, {
      driverSnap: null,
      sheet: { vehicle_snapshot: { ownership: 'OWN', vendor_name: '본사직영' } },
      switchOn: false,
      actor,
      newDriverRef: fakeRef,
      nowDate,
    });
    expect(ownRes.create!.data.vendor_name).toBeNull();
  });
});
