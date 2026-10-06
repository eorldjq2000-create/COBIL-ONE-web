import { describe, expect, it } from 'vitest';
import { toKstDateString } from '@/lib/kst';
import {
  bucketId,
  buildApiEvent,
  extractSubjects,
  sanitizeQuery,
} from './accessLogEntry';

describe('accessLogEntry', () => {
  it('bucketId: 일반 및 overflow 시간대 ID 생성', () => {
    expect(bucketId('2026-10-06', 'usr-123')).toBe('2026-10-06_usr-123');
    expect(bucketId('2026-10-06', 'usr-123', '09')).toBe('2026-10-06_usr-123_h09');
  });

  it('sanitizeQuery: 민감 키 대소문자 무관 제거, keyword 보존, 200자 제한', () => {
    const raw = '?token=secret1&page=2&idToken=jwt&password=pass&code=123&otp=999&pin=0000&apiKey=key123&keyword=test&targetUid=u1';
    const sanitized = sanitizeQuery(raw);

    expect(sanitized).toContain('page=2');
    expect(sanitized).toContain('keyword=test');
    expect(sanitized).toContain('targetUid=u1');
    expect(sanitized).not.toContain('token=secret1');
    expect(sanitized).not.toContain('idToken=jwt');
    expect(sanitized).not.toContain('password=pass');
    expect(sanitized).not.toContain('code=123');
    expect(sanitized).not.toContain('otp=999');
    expect(sanitized).not.toContain('pin=0000');
    expect(sanitized).not.toContain('apiKey=key123');

    const longQuery = 'param=' + 'a'.repeat(300);
    expect(sanitizeQuery(longQuery).length).toBe(200);
  });

  it('extractSubjects: 포함 키 및 1단계 배열 객체 추출', () => {
    const body = {
      targetUid: 'u_target',
      employee_uid: 'e_100',
      workerUid: 'w_200',
      assignments: [{ uid: 'assign_1' }, { uid: 'assign_2' }],
    };
    const subjects = extractSubjects(body);
    expect(subjects).toContain('u_target');
    expect(subjects).toContain('e_100');
    expect(subjects).toContain('w_200');
    expect(subjects).toContain('assign_1');
    expect(subjects).toContain('assign_2');
  });

  it('extractSubjects: 무시 대상(2단계 중첩, 전화, 이름, 이메일, 129자, 공백 등)', () => {
    const body = {
      phone: '01012345678',
      name: '홍길동',
      email: 'test@cobil.kr',
      deep: { deeper: { uid: 'should_ignore' } },
      targetUid: 'user with space',
      applicantId: 'user@email.com',
      workerUid: 'a'.repeat(129),
      user_id: 'valid_user_1',
    };
    const subjects = extractSubjects(body);
    expect(subjects).toEqual(['valid_user_1']);
  });

  it('extractSubjects: 51개 입력은 50개로 자름', () => {
    const ids = Array.from({ length: 55 }, (_, i) => `uid_${i}`);
    const subjects = extractSubjects({ uids: ids });
    expect(subjects.length).toBe(50);
  });

  it('extractSubjects: 쿼리스트링 허용 id 키 추출', () => {
    const query = '?targetUid=from_query_1&other=val';
    const subjects = extractSubjects(null, query);
    expect(subjects).toEqual(['from_query_1']);
  });

  it('KST 경계 검증: 14:59:59.999Z vs 15:00:00.000Z', () => {
    const d1 = new Date('2026-10-31T14:59:59.999Z');
    const d2 = new Date('2026-10-31T15:00:00.000Z');
    expect(toKstDateString(d1)).toBe('2026-10-31');
    expect(toKstDateString(d2)).toBe('2026-11-01');
  });

  it('buildApiEvent: undefined 제거 및 난수 nonce(i) 매번 변경 확인', () => {
    const e1 = buildApiEvent({ pathname: '/api/hr/staff', ip: '1.2.3.4' });
    const e2 = buildApiEvent({ pathname: '/api/hr/staff', ip: '1.2.3.4' });

    expect(e1.p).toBe('/api/hr/staff');
    expect(e1.k).toBe('API');
    expect(e1.r).toBe('OK');
    expect(e1.i).toBeDefined();
    expect(e2.i).toBeDefined();
    expect(e1.i).not.toBe(e2.i);
    expect('q' in e1).toBe(false);
    expect('s' in e1).toBe(false);
  });
});
