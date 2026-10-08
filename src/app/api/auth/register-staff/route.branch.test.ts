import { describe, it, expect, beforeEach } from 'vitest';
import { resolveJoinBranch } from './resolveJoinBranch';

// 경로 기반 메모리 목 — 트랜잭션 get(문서·쿼리)만 쓴다
let store: Record<string, any>;
const ref = (p: string): any => ({ id: p.split('/').pop(), path: p, get: async () => ({ id: p.split('/').pop(), exists: p in store, data: () => store[p] }) });
const col = (c: string): any => {
  const q = (filters: Array<[string, unknown]>): any => ({
    where: (f: string, _o: string, v: unknown) => q([...filters, [f, v]]),
    get: async () => {
      const docs = Object.keys(store).filter((k) => k.startsWith(`${c}/`) && !k.slice(c.length + 1).includes('/') && filters.every(([f, v]) => store[k]?.[f] === v))
        .map((k) => ({ id: k.split('/').pop(), ref: ref(k), data: () => store[k] }));
      return { docs, empty: docs.length === 0 };
    },
  });
  return { doc: (id: string) => ref(`${c}/${id}`), ...q([]) };
};
const db: any = { collection: (c: string) => ({ ...col(c), doc: (id: string) => ({ ...ref(`${c}/${id}`), collection: (s: string) => col(`${c}/${id}/${s}`) }) }) };
const t: any = { get: (r: any) => r.get() };
const CC = 'C1';
const BR = `Companies/${CC}/Branches`;

beforeEach(() => { store = { [`${BR}/B1`]: { name: '강남', status: 'ACTIVE' }, [`${BR}/OLD`]: { name: '폐지', status: 'DELETED' } }; });

describe('가입 지점 해석 (BR-C1)', () => {
  it('지점 코드에 branch_uid(ACTIVE) → 그 값·마스터 이름', async () => {
    expect(await resolveJoinBranch(t, db, CC, { codeDoc: { branch_uid: 'B1', branch_name: '옛이름' }, switchOn: false }))
      .toEqual({ branch: '강남', branch_uid: 'B1' });
  });
  it('코드에 uid 없고 이름이 마스터에 있음 → 그 uid', async () => {
    expect(await resolveJoinBranch(t, db, CC, { codeDoc: { branch_name: '강남' }, switchOn: true }))
      .toEqual({ branch: '강남', branch_uid: 'B1' });
  });
  it('코드의 uid·이름 둘 다 못 찾음: 스위치 꺼짐 → 이름만(uid null), 켜짐 → BRANCH_CHANGED', async () => {
    expect(await resolveJoinBranch(t, db, CC, { codeDoc: { branch_uid: 'OLD', branch_name: '판교' }, switchOn: false }))
      .toEqual({ branch: '판교', branch_uid: null });
    await expect(resolveJoinBranch(t, db, CC, { codeDoc: { branch_uid: 'OLD', branch_name: '판교' }, switchOn: true }))
      .rejects.toThrow('BRANCH_CHANGED');
  });
  it("초대 '강남' → uid / 본사 별칭 → 본사·null", async () => {
    expect(await resolveJoinBranch(t, db, CC, { inviteBranchName: '강남', switchOn: true })).toEqual({ branch: '강남', branch_uid: 'B1' });
    expect(await resolveJoinBranch(t, db, CC, { inviteBranchName: '본사', switchOn: true })).toEqual({ branch: '본사', branch_uid: null });
  });
  it("초대 '폐지'(삭제된 지점): 스위치 꺼짐 → 이름만, 켜짐 → BRANCH_CHANGED", async () => {
    expect(await resolveJoinBranch(t, db, CC, { inviteBranchName: '폐지', switchOn: false })).toEqual({ branch: '폐지', branch_uid: null });
    await expect(resolveJoinBranch(t, db, CC, { inviteBranchName: '폐지', switchOn: true })).rejects.toThrow('BRANCH_CHANGED');
  });
  it('지점 정보 없음 → 둘 다 null', async () => {
    expect(await resolveJoinBranch(t, db, CC, { switchOn: true })).toEqual({ branch: null, branch_uid: null });
  });
});
