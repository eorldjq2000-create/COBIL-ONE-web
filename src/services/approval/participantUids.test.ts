import { describe, it, expect } from 'vitest';
import { computeParticipantUids, mergeParticipantUids } from './participantUids';

describe('computeParticipantUids — canSeeApproval 과 같은 집합', () => {
  it('병렬 approvers 2 + cc 1 + 기안자 → 4', () => {
    const doc = {
      requester_uid: 'R',
      approval_line: [{ approvers: [{ uid: 'A1' }, { approverUid: 'A2' }] }],
      cc_uids: ['C1'],
    };
    expect(computeParticipantUids(doc)).toEqual(['A1', 'A2', 'C1', 'R']);
  });

  it('중복·null·빈 문자열·숫자 → 문자열만, 중복 제거', () => {
    const doc = {
      requester_uid: 'R', uid: 'R', drafter_uid: '',
      approval_line: [{ uid: 'A1' }, { uid: null }, { approverUid: 7 }, { uid: 'A1' }],
      cc_uids: ['', null, 'C1', 3],
    };
    expect(computeParticipantUids(doc as any)).toEqual(['A1', 'C1', 'R']);
  });

  it('결재선 없음 → 기안자만 / approver_uid 포함', () => {
    expect(computeParticipantUids({ requester_uid: 'R' })).toEqual(['R']);
    expect(computeParticipantUids({ requester_uid: 'R', approver_uid: 'X' })).toEqual(['R', 'X']);
    expect(computeParticipantUids(null)).toEqual([]);
  });

  it('merge 는 기존 원소를 유지(감소 없음)하고 새 결재자를 더한다', () => {
    const merged = mergeParticipantUids(['OLD', 'R', 3], { requester_uid: 'R', approval_line: [{ uid: 'NEW' }] });
    expect(merged).toEqual(['NEW', 'OLD', 'R']);
    expect(mergeParticipantUids(undefined, { requester_uid: 'R' })).toEqual(['R']);
  });
});
