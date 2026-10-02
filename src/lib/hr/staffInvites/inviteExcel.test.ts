import { describe, it, expect } from 'vitest';
import {
  toResultRows,
  toErrorRows,
  TEMPLATE_HEADERS,
  TEMPLATE_SAMPLE_ROW,
  RESULT_HEADERS,
  ERROR_HEADERS,
  InviteResultItem,
  InviteErrorRow,
} from './inviteExcel';

describe('inviteExcel pure functions', () => {
  describe('toResultRows', () => {
    it('1. 일반 초대 결과 항목을 올바른 열 순서로 매핑한다', () => {
      const items: InviteResultItem[] = [
        {
          name: '김민수',
          rank: '대리',
          department: '영업부',
          code: 'K7QX-9M2P-AB12',
          link: '/ko/register-staff#invite=K7QX-9M2P-AB12',
          expires_at: '2026-11-01T00:00:00.000Z',
        },
      ];

      const rows = toResultRows(items, 'https://example.com');
      expect(rows).toHaveLength(1);
      expect(rows[0]).toEqual([
        '김민수',
        '대리',
        '영업부',
        'K7QX-9M2P-AB12',
        'https://example.com/ko/register-staff#invite=K7QX-9M2P-AB12',
        '2026-11-01',
      ]);
    });

    it('2. 직급이 누락된 경우 기본값 사원으로 채워진다', () => {
      const items: InviteResultItem[] = [
        {
          name: '이수진',
          code: 'ABCD-EFGH-JK12',
          link: 'https://example.com/link',
        },
      ];

      const rows = toResultRows(items);
      expect(rows[0][1]).toBe('사원');
    });

    it('3. 수식 주입 기호(=, +, -, @)로 시작하는 셀은 safeCell에 의해 따옴표가 접두된다', () => {
      const items: InviteResultItem[] = [
        {
          name: '=cmd|calc!A0',
          rank: '+팀장',
          department: '-총무',
          code: '@HACK-1234-5678',
          link: '/ko/register-staff#invite=test',
        },
      ];

      const rows = toResultRows(items, 'https://example.com');
      expect(rows[0][0]).toBe("'=cmd|calc!A0");
      expect(rows[0][1]).toBe("'+팀장");
      expect(rows[0][2]).toBe("'-총무");
      expect(rows[0][3]).toBe("'@HACK-1234-5678");
    });
  });

  describe('toErrorRows', () => {
    it('4. ok: false 인 오류 행만 필터링하여 오류 사유와 함께 반환한다', () => {
      const testRows: InviteErrorRow[] = [
        {
          row: 2,
          ok: true,
          data: { name: '정상직원', rank: '사원' },
        },
        {
          row: 3,
          ok: false,
          data: { name: '', rank: '부장', department: '개발' },
          errors: [{ code: 'NAME_REQUIRED', message: '이름이 비었습니다.' }],
        },
        {
          row: 4,
          ok: false,
          data: { name: '김철수', employee_id: 'DUP-1' },
          errors: [
            { code: 'DUPLICATE_EMPLOYEE_ID', message: '사번이 중복되었습니다.' },
            { code: 'DATE_INVALID', message: '입사일 형식이 잘못되었습니다.' },
          ],
        },
      ];

      const errorRows = toErrorRows(testRows);
      expect(errorRows).toHaveLength(2);
      expect(errorRows[0][0]).toBe(3);
      expect(errorRows[0][9]).toBe('이름이 비었습니다.');
      expect(errorRows[1][0]).toBe(4);
      expect(errorRows[1][9]).toBe('사번이 중복되었습니다.; 입사일 형식이 잘못되었습니다.');
    });

    it('5. 오류 행의 텍스트 필드에도 safeCell이 적용된다', () => {
      const testRows: InviteErrorRow[] = [
        {
          row: 5,
          ok: false,
          data: {
            name: '=1+1',
            email: '+test@cobil.com',
            phone: '-01000000000',
            rank: '@과장',
          },
          errors: [{ code: 'CUSTOM', message: '=ALERT()' }],
        },
      ];

      const errorRows = toErrorRows(testRows);
      expect(errorRows[0][1]).toBe("'=1+1");
      expect(errorRows[0][2]).toBe("'+test@cobil.com");
      expect(errorRows[0][3]).toBe("'-01000000000");
      expect(errorRows[0][4]).toBe("'@과장");
      expect(errorRows[0][9]).toBe("'=ALERT()");
    });
  });

  describe('상수 규격 검증', () => {
    it('6. 템플릿 헤더 및 예시 데이터 필드 수와 규격이 일치한다', () => {
      expect(TEMPLATE_HEADERS).toHaveLength(8);
      expect(TEMPLATE_SAMPLE_ROW).toHaveLength(8);
      expect(RESULT_HEADERS).toContain('초대 코드');
      expect(ERROR_HEADERS).toContain('오류 사유');
    });
  });
});
