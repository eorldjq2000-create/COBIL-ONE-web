import { describe, expect, it, vi } from 'vitest';
import { validateBatch } from './batchValidate';

function createMockDb(store: Map<string, any>, updateSpy?: any) {
  const getSubDoc = (path: string, id: string) => ({
    id,
    path,
    get: async () => ({
      exists: store.has(path),
      id,
      ref: { path },
      data: () => store.get(path),
    }),
    update: async (data: any) => {
      if (updateSpy) updateSpy(data);
      store.set(path, { ...store.get(path), ...data });
    },
  });

  return {
    collection: (col: string) => ({
      doc: (id: string) => ({
        id,
        path: `${col}/${id}`,
        get: async () => ({
          exists: store.has(`${col}/${id}`),
          id,
          ref: { path: `${col}/${id}` },
          data: () => store.get(`${col}/${id}`),
        }),
        update: async (data: any) => {
          if (updateSpy) updateSpy(data);
          store.set(`${col}/${id}`, { ...store.get(`${col}/${id}`), ...data });
        },
        collection: (sub: string) => ({
          doc: (subId: string) => getSubDoc(`${col}/${id}/${sub}/${subId}`, subId),
        }),
      }),
    }),
    getAll: async (...refs: any[]) =>
      refs.map((r) => ({
        exists: store.has(r.path),
        id: r.id,
        ref: { path: r.path },
        data: () => store.get(r.path),
      })),
  } as any;
}

describe('batchValidate', () => {
  const cc = 'TEST_CO';
  const actor = {
    uid: 'u_tester',
    company_code: cc,
    userData: { company_code: cc, role: 'master', branch_uid: 'b_main' },
  };

  it('1. 묶음 없으면 404', async () => {
    const db = createMockDb(new Map());
    const res = await validateBatch(db, actor, 'non_existent');
    expect(res.status).toBe(404);
    expect(res.code).toBe('BATCH_NOT_FOUND');
  });

  it('2. 지점 권한 없으면 404', async () => {
    const store = new Map<string, any>([
      [`Companies/${cc}`, { branch_isolation: true }],
      [`Companies/${cc}/FilingBatches/b1`, { branch_uid: 'b_other', form_id: 'COMWEL_ACQ_2026', lines: [], status: 'DRAFT' }],
    ]);
    const limitedActor = {
      uid: 'u_branch',
      company_code: cc,
      userData: { company_code: cc, role: 'staff', branch_uid: 'b_my', allowed_branch_uids: ['b_my'] },
    };
    const db = createMockDb(store);
    const res = await validateBatch(db, limitedActor, 'b1');
    expect(res.status).toBe(404);
  });

  it('3. DISCARDED 상태면 409 INVALID_STATUS', async () => {
    const store = new Map<string, any>([
      [`Companies/${cc}/FilingBatches/b1`, { form_id: 'COMWEL_ACQ_2026', lines: [], status: 'DISCARDED' }],
    ]);
    const db = createMockDb(store);
    const res = await validateBatch(db, actor, 'b1');
    expect(res.status).toBe(409);
    expect(res.code).toBe('INVALID_STATUS');
  });

  it('4. 검증 결과 반환 및 오류 객체에 값 원문 0', async () => {
    const store = new Map<string, any>([
      [`Companies/${cc}/FilingBatches/b1`, {
        kind: 'ACQ',
        agency: 'COMWEL',
        form_id: 'COMWEL_ACQ_2026',
        status: 'DRAFT',
        lines: [{ uid: 'u1', employee_name: '홍길동', event_id: 'ev1', supplement: {}, excluded: false }],
        row_count: 0,
        error_count: 0,
        warning_count: 0,
      }],
      [`Companies/${cc}/InsuranceEvents/ev1`, { uid: 'u1', employee_name: '홍길동', event_date: '2026-03-01' }],
      [`Companies/${cc}/InsuranceStatuses/u1`, { uid: 'u1', employee_name: '홍길동' }],
      [`Companies/${cc}/HrFilingProfile/main`, { business_reg_no: '123-45-67890', insurance_site_no: '12345678901', employer_name: '김대표' }],
    ]);
    const updateSpy = vi.fn();
    const db = createMockDb(store, updateSpy);

    const res = await validateBatch(db, actor, 'b1');
    expect(res.status).toBe(200);
    expect(res.data).toBeDefined();
    expect(res.data?.form.id).toBe('COMWEL_ACQ_2026');
    expect(res.data?.rows).toHaveLength(1);

    for (const err of (res.data?.errors || [])) {
      expect(err).toHaveProperty('row');
      expect(err).toHaveProperty('field');
      expect(err).toHaveProperty('code');
      expect((err as any).value).toBeUndefined();
    }
    expect(updateSpy).toHaveBeenCalledTimes(1);
  });

  it('5. 검증 숫자 안 바뀌면 쓰기 0', async () => {
    const store = new Map<string, any>([
      [`Companies/${cc}/FilingBatches/b1`, {
        kind: 'DAILY_WORK',
        agency: 'COMWEL',
        form_id: 'COMWEL_DAILY_WORK_2026',
        period: '2026-05',
        status: 'DRAFT',
        lines: [{ uid: 'u1', employee_name: '일용직1', supplement: { work_days: 10, work_hours: 80, monthly_wage: 1500000 }, excluded: false }],
        row_count: 1,
        error_count: 0,
        warning_count: 0,
      }],
    ]);
    const updateSpy = vi.fn();
    const db = createMockDb(store, updateSpy);

    const res = await validateBatch(db, actor, 'b1');
    expect(res.status).toBe(200);
    expect(updateSpy).toHaveBeenCalledTimes(0);
  });
});
