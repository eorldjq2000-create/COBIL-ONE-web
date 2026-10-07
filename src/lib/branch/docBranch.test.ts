import { describe, it, expect, vi } from 'vitest';
import {
  ISOLATED_COLLECTIONS,
  isIsolatedCollection,
  actorBranchUid,
  resolveActorBranchUid,
  docBranchUid,
  BranchForbiddenError,
} from './docBranch';
import { HQ_BRANCH_UID, COMMON_BRANCH } from './branchScope';

describe('docBranch - 지점 격리 공용 헬퍼', () => {
  it('actorBranchUid: 무효값(undefined, null, 빈문자, 공백, HQ, 공통, 비문자)은 HQ, 유효 지점은 정규화', () => {
    expect(actorBranchUid(undefined)).toBe(HQ_BRANCH_UID);
    expect(actorBranchUid(null)).toBe(HQ_BRANCH_UID);
    expect(actorBranchUid('')).toBe(HQ_BRANCH_UID);
    expect(actorBranchUid('  ')).toBe(HQ_BRANCH_UID);
    expect(actorBranchUid(HQ_BRANCH_UID)).toBe(HQ_BRANCH_UID);
    expect(actorBranchUid(COMMON_BRANCH)).toBe(HQ_BRANCH_UID);
    expect(actorBranchUid(123)).toBe(HQ_BRANCH_UID);

    // 객체 형태 전달
    expect(actorBranchUid({ branch_uid: undefined })).toBe(HQ_BRANCH_UID);
    expect(actorBranchUid({ branch_uid: null })).toBe(HQ_BRANCH_UID);
    expect(actorBranchUid({ branch_uid: '' })).toBe(HQ_BRANCH_UID);
    expect(actorBranchUid({ branch_uid: '   ' })).toBe(HQ_BRANCH_UID);
    expect(actorBranchUid({ branch_uid: HQ_BRANCH_UID })).toBe(HQ_BRANCH_UID);
    expect(actorBranchUid({ branch_uid: COMMON_BRANCH })).toBe(HQ_BRANCH_UID);
    expect(actorBranchUid({ branch_uid: 123 as any })).toBe(HQ_BRANCH_UID);

    // 유효 지점
    expect(actorBranchUid(' B1 ')).toBe('B1');
    expect(actorBranchUid({ branch_uid: ' B1 ' })).toBe('B1');
    // 지점 이름·코드는 uid 로 쓰지 않는다(이름→ID 는 BR2 이관)
    expect(actorBranchUid({ branch_code: ' B2 ' })).toBe(HQ_BRANCH_UID);
    expect(actorBranchUid({ branch: '강남점' })).toBe(HQ_BRANCH_UID);
  });

  it('docBranchUid: common, source, actor 우선순위 판정', () => {
    const actorUser = { branch_uid: 'B1' };

    // common true 이면 무조건 공통
    expect(docBranchUid({ actor: actorUser, source: { branch_uid: 'B2' }, common: true })).toBe(COMMON_BRANCH);

    // source.branch_uid 유효(B2) -> B2
    expect(docBranchUid({ actor: actorUser, source: { branch_uid: 'B2' } })).toBe('B2');

    // source 공통 -> 공통
    expect(docBranchUid({ actor: actorUser, source: { branch_uid: COMMON_BRANCH } })).toBe(COMMON_BRANCH);

    // source 빈값, 빈객체, null -> actor 지점(B1)
    expect(docBranchUid({ actor: actorUser, source: { branch_uid: '' } })).toBe('B1');
    expect(docBranchUid({ actor: actorUser, source: {} })).toBe('B1');
    expect(docBranchUid({ actor: actorUser, source: null })).toBe('B1');
  });

  it('isIsolatedCollection: 격리 컬렉션 판정 (Clients 등 비격리는 false)', () => {
    expect(isIsolatedCollection('Clients')).toBe(false);
    expect(isIsolatedCollection('Items')).toBe(false);
    expect(isIsolatedCollection('Inventory')).toBe(true);
    expect(isIsolatedCollection('SalesOrders')).toBe(true);
    expect(isIsolatedCollection('BOM')).toBe(true);
  });

  it('resolveActorBranchUid: 사용자 문서 조회 후 지점 반환 및 미존재 시 HQ 반환', async () => {
    const mockDb: any = {
      collection: (col: string) => ({
        doc: (uid: string) => ({
          get: vi.fn(async () => {
            if (uid === 'U_EXISTS') return { exists: true, data: () => ({ branch_uid: 'B_JEJU' }) };
            return { exists: false, data: () => null };
          }),
        }),
      }),
    };

    expect(await resolveActorBranchUid(mockDb, 'COMP_1', 'U_EXISTS')).toBe('B_JEJU');
    expect(await resolveActorBranchUid(mockDb, 'COMP_1', 'U_NOT_FOUND')).toBe(HQ_BRANCH_UID);
    expect(await resolveActorBranchUid(mockDb, 'COMP_1', null)).toBe(HQ_BRANCH_UID);
  });

  it('BranchForbiddenError 기본 메시지 및 name 확인', () => {
    const err = new BranchForbiddenError();
    expect(err.name).toBe('BranchForbiddenError');
    expect(err.message).toBe('다른 지점 문서는 수정할 수 없습니다.');
  });
});
