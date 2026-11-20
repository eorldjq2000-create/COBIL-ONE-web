import { describe, it, expect } from 'vitest';
import type { AppUser } from '@/contexts/AuthContext';
import { computeApprovalCategories, filterSecuredDocs } from './filterUtils';
import type { ApprovalDocItem } from './types';

const me = {
  uid: 'auth-user-1', member_id: 'member-1', user_name: '나', role: 'staff', rank: '사원', company_code: 'C1',
} as unknown as AppUser;

const doc = (over: Partial<ApprovalDocItem>): ApprovalDocItem => ({
  id: 'd', title: 't', status: 'PENDING', current_step_index: 0, requester_name: '남', approval_line: [], ...over,
} as unknown as ApprovalDocItem);

describe('PGR137: 현재 사용자는 회원 id 로 판정한다', () => {
  it('내가 올린 문서는 requester_uid 가 회원 id 인 문서다', () => {
    const mine = doc({ id: 'mine', requester_uid: 'member-1' });
    const byAuthId = doc({ id: 'auth', requester_uid: 'auth-user-1' });
    const { getFilteredList } = computeApprovalCategories([mine, byAuthId], me);
    expect(getFilteredList('my_drafts').map((d) => d.id)).toEqual(['mine']);
  });

  it('결재 단계 uid 가 회원 id 인 문서는 보안 필터를 통과한다', () => {
    const step = doc({ id: 'step', requester_uid: 'member-9', approval_line: [{ uid: 'member-1', status: 'PENDING' }] as never });
    const other = doc({ id: 'other', requester_uid: 'member-9', approval_line: [{ uid: 'auth-user-1', status: 'PENDING' }] as never });
    expect(filterSecuredDocs([step, other], me).map((d) => d.id)).toEqual(['step']);
  });

  it('회원 id 가 없으면 빈 requester_uid 문서를 내 문서로 보지 않는다', () => {
    const noMember = { ...me, member_id: null } as unknown as AppUser;
    const blank = doc({ id: 'blank', requester_uid: '' });
    expect(filterSecuredDocs([blank], noMember)).toEqual([]);
    expect(computeApprovalCategories([blank], noMember).getFilteredList('my_drafts')).toEqual([]);
  });
});
