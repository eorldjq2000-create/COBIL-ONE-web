import { describe, it, expect } from 'vitest';
import { resolveJoinBranch } from './resolveJoinBranch';

describe('resolveJoinBranch fail-closed (H1C)', () => {
  const CC = 'TEST_COMP';

  const makeMockDb = (branches: Record<string, any>) => {
    const docRef = (path: string): any => ({
      path,
      id: path.split('/').pop(),
      get: async () => ({
        id: path.split('/').pop(),
        exists: path in branches,
        data: () => branches[path],
      }),
    });

    const colRef = (colPath: string): any => ({
      doc: (id: string) => docRef(`${colPath}/${id}`),
      where: (field: string, _op: string, val: any) => ({
        get: async () => {
          const docs = Object.entries(branches)
            .filter(([p, data]) => p.startsWith(`${colPath}/`) && data[field] === val)
            .map(([p, data]) => ({
              id: p.split('/').pop(),
              ref: docRef(p),
              data: () => data,
            }));
          return { docs, empty: docs.length === 0 };
        },
      }),
    });

    const db: any = {
      collection: (c: string) => ({
        ...colRef(c),
        doc: (id: string) => ({
          ...docRef(`${c}/${id}`),
          collection: (sub: string) => colRef(`${c}/${id}/${sub}`),
        }),
      }),
    };

    const t: any = {
      get: async (target: any) => target.get(),
    };

    return { db, t };
  };

  const branches = {
    [`Companies/${CC}/Branches/B_ACTIVE`]: { name: '강남점', status: 'ACTIVE' },
    [`Companies/${CC}/Branches/B_DELETED`]: { name: '폐쇄점', status: 'DELETED' },
  };

  it('코드 문서 branch_uid 가 DELETED 지점 + 이름 미일치: switchOn true → BRANCH_CHANGED throw', async () => {
    const { db, t } = makeMockDb(branches);
    await expect(
      resolveJoinBranch(t, db, CC, {
        codeDoc: { branch_uid: 'B_DELETED', branch_name: '없는이름' },
        switchOn: true,
      })
    ).rejects.toThrow('BRANCH_CHANGED');
  });

  it('코드 문서 branch_uid 가 DELETED 지점 + 이름 미일치: switchOn false → {branch: 이름, branch_uid: null}', async () => {
    const { db, t } = makeMockDb(branches);
    const result = await resolveJoinBranch(t, db, CC, {
      codeDoc: { branch_uid: 'B_DELETED', branch_name: '없는이름' },
      switchOn: false,
    });
    expect(result).toEqual({ branch: '없는이름', branch_uid: null });
  });

  it('이름 없음: switchOn true → BRANCH_CHANGED throw', async () => {
    const { db, t } = makeMockDb(branches);
    await expect(
      resolveJoinBranch(t, db, CC, {
        codeDoc: { branch_uid: 'B_DELETED', branch_name: null },
        switchOn: true,
      })
    ).rejects.toThrow('BRANCH_CHANGED');
  });

  it('이름 없음: switchOn false → {null, null}', async () => {
    const { db, t } = makeMockDb(branches);
    const result = await resolveJoinBranch(t, db, CC, {
      codeDoc: { branch_uid: 'B_DELETED', branch_name: null },
      switchOn: false,
    });
    expect(result).toEqual({ branch: null, branch_uid: null });
  });

  it('정상 ACTIVE 지점: switchOn true/false 모두 같은 결과', async () => {
    const { db, t } = makeMockDb(branches);
    const resOn = await resolveJoinBranch(t, db, CC, {
      codeDoc: { branch_uid: 'B_ACTIVE', branch_name: '강남점' },
      switchOn: true,
    });
    const resOff = await resolveJoinBranch(t, db, CC, {
      codeDoc: { branch_uid: 'B_ACTIVE', branch_name: '강남점' },
      switchOn: false,
    });
    expect(resOn).toEqual({ branch: '강남점', branch_uid: 'B_ACTIVE' });
    expect(resOff).toEqual({ branch: '강남점', branch_uid: 'B_ACTIVE' });
  });
});
