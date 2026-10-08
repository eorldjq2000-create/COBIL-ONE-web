import { describe, it, expect, vi, beforeEach } from 'vitest';
import { emitInsuranceEvent } from './emitInsuranceEvent';
import { toKstDateString } from '@/lib/kst';

describe('emitInsuranceEvent unit tests', () => {
  let createdDocs: Record<string, any>;
  let mockDoc: any;
  let mockCollection: any;
  let mockDb: any;

  beforeEach(() => {
    createdDocs = {};
    mockDoc = vi.fn((id: string) => ({
      create: vi.fn(async (data: any) => {
        if (createdDocs[id]) {
          const err: any = new Error('ALREADY_EXISTS');
          err.code = 6;
          throw err;
        }
        createdDocs[id] = data;
      }),
    }));

    mockCollection = vi.fn((name: string) => {
      if (name === 'InsuranceEvents') {
        return { doc: mockDoc };
      }
      return { doc: () => ({ collection: mockCollection }) };
    });

    mockDb = {
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: mockCollection,
        })),
      })),
    };
  });

  it('정상 취득(ACQUIRE) 이벤트를 올바르게 생성하고 주민번호·이메일·전화 필드가 0개여야 한다', async () => {
    await emitInsuranceEvent(mockDb, {
      type: 'ACQUIRE',
      cc: 'COMP_A',
      uid: 'user-01',
      name: '홍길동',
      date: '2026-03-01',
      source: 'REGISTER_STAFF',
      workType: '정규직',
      actor: { uid: 'user-01', branch_uid: 'br-hq' },
    });

    const eventId = 'ACQUIRE_user-01_2026-03-01';
    expect(createdDocs[eventId]).toBeDefined();
    const doc = createdDocs[eventId];

    expect(doc.id).toBe(eventId);
    expect(doc.type).toBe('ACQUIRE');
    expect(doc.employee_name).toBe('홍길동');
    expect(doc.event_date).toBe('2026-03-01');
    expect(doc.source).toBe('REGISTER_STAFF');
    expect(doc.filing_state).toBe('DRAFT');
    expect(doc.layoutVerified).toBe(false);

    // 개인정보 필드 0개 단언
    expect(doc.resident_number).toBeUndefined();
    expect(doc.residentNumber).toBeUndefined();
    expect(doc.email).toBeUndefined();
    expect(doc.phone).toBeUndefined();
    expect(doc.phoneNumber).toBeUndefined();
  });

  it('join_date 없음 시 오늘 KST 날짜로 자동 채택된다', async () => {
    await emitInsuranceEvent(mockDb, {
      type: 'ACQUIRE',
      cc: 'COMP_A',
      uid: 'user-02',
      name: '김철수',
      date: null,
      source: 'APPROVE_STAFF',
    });

    const todayKst = toKstDateString();
    const eventId = `ACQUIRE_user-02_${todayKst}`;
    expect(createdDocs[eventId]).toBeDefined();
    expect(createdDocs[eventId].event_date).toBe(todayKst);
  });

  it('정상 상실(LOSE) 이벤트는 퇴사일 익일(퇴사일+1)을 상실일로 계산한다', async () => {
    await emitInsuranceEvent(mockDb, {
      type: 'LOSE',
      cc: 'COMP_A',
      uid: 'user-03',
      name: '이영희',
      date: '2026-01-31',
      source: 'LEAVE_COMPANY',
    });

    const eventId = 'LOSE_user-03_2026-02-01';
    expect(createdDocs[eventId]).toBeDefined();
    expect(createdDocs[eventId].event_date).toBe('2026-02-01');
    expect(createdDocs[eventId].type).toBe('LOSE');
  });

  it('work_type이 알바·프리랜서·퇴직자인 경우 ACQUIRE 이벤트 0건', async () => {
    for (const restricted of ['알바', '프리랜서', '퇴직자']) {
      await emitInsuranceEvent(mockDb, {
        type: 'ACQUIRE',
        cc: 'COMP_A',
        uid: `user-restricted-${restricted}`,
        name: '제외자',
        date: '2026-03-01',
        source: 'REGISTER_STAFF',
        workType: restricted,
      });
    }

    expect(Object.keys(createdDocs).length).toBe(0);
  });

  it('같은 uid·날짜 2회 호출 시 create 1회만 반영되고 ALREADY_EXISTS는 무시된다', async () => {
    const params = {
      type: 'ACQUIRE' as const,
      cc: 'COMP_A',
      uid: 'user-dup',
      name: '중복자',
      date: '2026-04-01',
      source: 'REGISTER_STAFF' as const,
    };

    await emitInsuranceEvent(mockDb, params);
    expect(Object.keys(createdDocs).length).toBe(1);

    // 동일 인자 재호출 - 예외 없이 성공
    await expect(emitInsuranceEvent(mockDb, params)).resolves.not.toThrow();
    expect(Object.keys(createdDocs).length).toBe(1);
  });

  it('헬퍼가 throw 하는 상황(Firestore 오류)에서도 절대 throw 하지 않고 고정문구만 출력한다', async () => {
    const errorDb = {
      collection: () => ({
        doc: () => ({
          collection: () => ({
            doc: () => ({
              create: vi.fn().mockRejectedValue(new Error('FATAL_FIRESTORE_CRASH')),
            }),
          }),
        }),
      }),
    };

    const spyConsoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    await expect(
      emitInsuranceEvent(errorDb, {
        type: 'ACQUIRE',
        cc: 'COMP_A',
        uid: 'user-err',
        name: '에러자',
        date: '2026-03-01',
        source: 'REGISTER_STAFF',
      })
    ).resolves.not.toThrow();

    expect(spyConsoleError).toHaveBeenCalledWith('[INSURANCE_EVENT]', '이벤트 기록 실패');
    spyConsoleError.mockRestore();
  });
});
