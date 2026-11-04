import { describe, it, expect } from 'vitest';
import {
  validateReply,
  validateTicketId,
  parseListQuery,
  filterTickets,
  buildReplyNotification,
  SupportTicketItem,
} from './supportReply';

describe('supportReply pure functions', () => {
  describe('validateReply', () => {
    it('빈 문자열 및 공백만 있는 경우 실패', () => {
      expect(validateReply('').valid).toBe(false);
      expect(validateReply('   \n\t  ').valid).toBe(false);
    });

    it('정확히 2000자인 경우 통과', () => {
      const text2000 = 'a'.repeat(2000);
      const res = validateReply(text2000);
      expect(res.valid).toBe(true);
      if (res.valid) {
        expect(res.value).toBe(text2000);
      }
    });

    it('2001자인 경우 실패', () => {
      const text2001 = 'a'.repeat(2001);
      expect(validateReply(text2001).valid).toBe(false);
    });

    it('숫자, null, undefined, 객체 등 비문자열인 경우 실패', () => {
      expect(validateReply(null).valid).toBe(false);
      expect(validateReply(undefined).valid).toBe(false);
      expect(validateReply(12345).valid).toBe(false);
      expect(validateReply({ text: 'reply' }).valid).toBe(false);
    });

    it('앞뒤 공백이 trim된 문자열 반환', () => {
      const res = validateReply('  안녕하세요 운영자입니다.  \n');
      expect(res.valid).toBe(true);
      if (res.valid) {
        expect(res.value).toBe('안녕하세요 운영자입니다.');
      }
    });
  });

  describe('validateTicketId', () => {
    it('영숫자, 언더스코어, 하이픈으로 구성된 1~64자 ID 통과', () => {
      expect(validateTicketId('ticket_123-abc').valid).toBe(true);
      expect(validateTicketId('a'.repeat(64)).valid).toBe(true);
    });

    it('상대경로, 슬래시, 빈값, 65자 초과 ID 실패', () => {
      expect(validateTicketId('../x').valid).toBe(false);
      expect(validateTicketId('a/b').valid).toBe(false);
      expect(validateTicketId('').valid).toBe(false);
      expect(validateTicketId('a'.repeat(65)).valid).toBe(false);
      expect(validateTicketId(null).valid).toBe(false);
    });
  });

  describe('parseListQuery', () => {
    it('status 파라미터 누락 또는 빈값이면 기본값 all 적용', () => {
      const res1 = parseListQuery({});
      expect(res1.valid).toBe(true);
      if (res1.valid) expect(res1.filter.status).toBe('all');

      const res2 = parseListQuery(new URLSearchParams(''));
      expect(res2.valid).toBe(true);
      if (res2.valid) expect(res2.filter.status).toBe('all');
    });

    it('status가 open 또는 closed인 경우 유효', () => {
      const resOpen = parseListQuery({ status: 'open' });
      expect(resOpen.valid).toBe(true);
      if (resOpen.valid) expect(resOpen.filter.status).toBe('open');

      const resClosed = parseListQuery({ status: 'closed' });
      expect(resClosed.valid).toBe(true);
      if (resClosed.valid) expect(resClosed.filter.status).toBe('closed');
    });

    it('허용되지 않는 status(예: ANSWERED) 실패', () => {
      const res = parseListQuery({ status: 'ANSWERED' });
      expect(res.valid).toBe(false);
    });

    it('company 검색어가 51자 이상인 경우 실패', () => {
      const res = parseListQuery({ company: 'c'.repeat(51) });
      expect(res.valid).toBe(false);
    });

    it('company 정상 입력 시 trim되어 저장', () => {
      const res = parseListQuery({ company: '  COBIL  ' });
      expect(res.valid).toBe(true);
      if (res.valid) expect(res.filter.company).toBe('COBIL');
    });
  });

  describe('filterTickets', () => {
    const dummyTickets: SupportTicketItem[] = [
      {
        id: 't1',
        uid: 'u1',
        email: 'user1@test.com',
        user_name: '홍길동',
        company_code: 'COMP_A',
        company_name: '코빌테크',
        title: '문의 1',
        content: '내용 1',
        status: 'open',
        created_at_ms: 1000,
      },
      {
        id: 't2',
        uid: 'u2',
        email: 'user2@test.com',
        user_name: '김철수',
        company_code: 'COMP_B',
        company_name: '알파솔루션',
        title: '문의 2',
        content: '내용 2',
        status: 'closed',
        reply: '답변완료',
        created_at_ms: 2000,
      },
      {
        id: 't3',
        uid: 'u3',
        email: 'user3@test.com',
        user_name: '이영희',
        company_code: null,
        company_name: null,
        title: '개인 문의',
        content: '내용 3',
        status: 'open',
        created_at_ms: 3000,
      },
    ];

    it('open 만 필터링', () => {
      const filtered = filterTickets(dummyTickets, { status: 'open', company: null });
      expect(filtered.map((t) => t.id)).toEqual(['t1', 't3']);
    });

    it('closed 만 필터링', () => {
      const filtered = filterTickets(dummyTickets, { status: 'closed', company: null });
      expect(filtered.map((t) => t.id)).toEqual(['t2']);
    });

    it('회사명 부분일치(대소문자 무시) 필터링', () => {
      const filtered = filterTickets(dummyTickets, { status: 'all', company: '코빌' });
      expect(filtered.map((t) => t.id)).toEqual(['t1']);
    });

    it('회사코드 완전일치(부분일치 제외) 필터링', () => {
      // 완전일치: COMP_A
      const exactMatch = filterTickets(dummyTickets, { status: 'all', company: 'comp_a' });
      expect(exactMatch.map((t) => t.id)).toEqual(['t1']);

      // 부분일치 시도: COMP -> 회사명에도 COMP가 없고 코드와 완전일치가 아니므로 매칭 없음
      const partialCode = filterTickets(dummyTickets, { status: 'all', company: 'COMP' });
      expect(partialCode.map((t) => t.id)).toEqual([]);
    });

    it('__none__ 은 company_code가 없는(null) 개인 문의만 필터링', () => {
      const filtered = filterTickets(dummyTickets, { status: 'all', company: '__none__' });
      expect(filtered.map((t) => t.id)).toEqual(['t3']);
    });
  });

  describe('buildReplyNotification', () => {
    it('문서 ID는 support_reply_<ticketId>, is_read는 false, body와 message가 동일', () => {
      const notif = buildReplyNotification('ticket_999', '로그인 오류 문의');
      expect(notif.docId).toBe('support_reply_ticket_999');
      expect(notif.data.type).toBe('support_reply');
      expect(notif.data.title).toBe('1:1 문의 답변이 도착했습니다');
      expect(notif.data.is_read).toBe(false);
      expect(notif.data.status).toBe('unread');
      expect(notif.data.body).toBe('"로그인 오류 문의" 문의에 운영자 답변이 등록되었습니다. 고객센터에서 확인하세요.');
      expect(notif.data.message).toBe(notif.data.body);
      expect(notif.data.payload_data).toEqual({ ticketId: 'ticket_999' });
    });

    it('제목이 40자를 초과하면 40자까지 잘려서 body에 포함', () => {
      const longTitle = '가나다라마바사아자차카타파하가나다라마바사아자차카타파하가나다라마바사아자차카타파하초과텍스트';
      expect(longTitle.length).toBeGreaterThan(40);
      const notif = buildReplyNotification('t_long', longTitle);
      const expectedSlice = longTitle.slice(0, 40);
      expect(notif.data.body).toContain(`"${expectedSlice}"`);
      expect(notif.data.body).not.toContain('초과텍스트');
    });
  });
});
