import { describe, expect, it } from 'vitest';
import { filterBySearch, computeApprovalCategories } from './filterUtils';
import type { ApprovalDocItem } from './types';
import type { AppUser } from '@/contexts/AuthContext';

describe('filterUtils - search and WITHDRAWN status', () => {
  const sampleDocs: ApprovalDocItem[] = [
    {
      id: 'doc-1',
      title: '10월 회식비 지출 결의서',
      requester_name: '홍길동',
      requester_uid: 'user-hong',
      doc_type: '지출결의서',
      status: 'PENDING',
    },
    {
      id: 'doc-2',
      title: '연차 휴가 신청',
      employee_name: '김철수',
      requester_uid: 'user-kim',
      type: '휴가신청서',
      status: 'APPROVED',
    },
    {
      id: 'doc-3',
      title: 'Server Migration Proposal',
      drafter_name: 'Alice Johnson',
      requester_uid: 'user-alice',
      doc_type: '기안서',
      status: 'WITHDRAWN',
    },
    {
      id: 'doc-4',
      title: '마케팅 예산 승인',
      requester_name: '홍길동',
      requester_uid: 'user-hong',
      doc_type: '지출결의서',
      status: 'REJECTED',
    },
  ];

  it('빈 검색어인 경우 원본 배열 그대로 반환', () => {
    expect(filterBySearch(sampleDocs, '')).toEqual(sampleDocs);
    expect(filterBySearch(sampleDocs, '   ')).toEqual(sampleDocs);
  });

  it('제목으로 검색 (공백 및 대소문자 무시)', () => {
    const res1 = filterBySearch(sampleDocs, '회식비지출');
    expect(res1).toHaveLength(1);
    expect(res1[0].id).toBe('doc-1');

    const res2 = filterBySearch(sampleDocs, 'server migration');
    expect(res2).toHaveLength(1);
    expect(res2[0].id).toBe('doc-3');
  });

  it('기안자 이름으로 검색', () => {
    const res = filterBySearch(sampleDocs, '김 철 수');
    expect(res).toHaveLength(1);
    expect(res[0].id).toBe('doc-2');

    const resAlice = filterBySearch(sampleDocs, 'alice');
    expect(resAlice).toHaveLength(1);
    expect(resAlice[0].id).toBe('doc-3');
  });

  it('문서 종류로 검색', () => {
    const res = filterBySearch(sampleDocs, '휴가');
    expect(res).toHaveLength(1);
    expect(res[0].id).toBe('doc-2');
  });

  it('WITHDRAWN 문서가 my_rejected 및 my_withdrawn 에 올바르게 포함됨', () => {
    const appUser: AppUser = {
      uid: 'user-alice',
      member_id: 'user-alice',
      email: 'alice@example.com',
      user_name: 'Alice Johnson',
      company_code: 'COMP-A',
      company_name: 'Test Corp',
      role: 'staff',
      rank: '사원',
      branch: '본사',
    };

    const { getFilteredList } = computeApprovalCategories(sampleDocs, appUser);
    const rejectedList = getFilteredList('my_rejected');
    expect(rejectedList.some((d) => d.id === 'doc-3')).toBe(true);

    const withdrawnList = getFilteredList('my_withdrawn');
    expect(withdrawnList).toHaveLength(1);
    expect(withdrawnList[0].id).toBe('doc-3');
  });
});
