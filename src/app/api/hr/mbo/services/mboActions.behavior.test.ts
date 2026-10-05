import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  submitSelfEvaluation,
  submitManagerEvaluation,
  submitExecutiveEvaluation,
} from './mboSubmissionActions';

describe('HR MBO Submission Actions Behavior — mboSubmissionActions', () => {
  let evalStore: Map<string, any>;
  let updateCount: number;

  const makeEvalDoc = (id: string) => ({
    id,
    get: async () => ({
      id,
      exists: evalStore.has(id),
      data: () => evalStore.get(id),
    }),
    update: async (data: any) => {
      updateCount++;
      const prev = evalStore.get(id) || {};
      evalStore.set(id, { ...prev, ...data });
    },
  });

  const companyRef = {
    firestore: {
      runTransaction: async (fn: (tx: any) => Promise<any>) => {
        let hasWritten = false;
        const tx = {
          get: async (docRef: any) => {
            if (hasWritten) throw new Error('Firestore transactions require all reads to be executed before all writes');
            return docRef.get();
          },
          update: (docRef: any, data: any) => {
            hasWritten = true;
            return docRef.update(data);
          },
        };
        return await fn(tx);
      },
    },
    collection: (colName: string) => {
      if (colName !== 'MboEvaluations') throw new Error(`Unexpected collection: ${colName}`);
      return { doc: (id: string) => makeEvalDoc(id) };
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    evalStore = new Map([
      [
        'eval_1',
        {
          employee_uid: 'emp_1',
          employee_name: '홍길동',
          head_uid: 'head_1',
          executive_uid: 'exec_1',
          branch: '본사',
          status: 'SELF_PENDING',
          self_score: null,
          manager_score: null,
          executive_score: null,
        },
      ],
    ]);
    updateCount = 0;
  });

  describe('1. submitSelfEvaluation', () => {
    it('입력 검증 실패: eval_id 또는 점수 누락/범위초과/NaN 시 400 및 쓰기 0회', async () => {
      const r1 = await submitSelfEvaluation(companyRef, 'emp_1', { self_score: 80 });
      const r2 = await submitSelfEvaluation(companyRef, 'emp_1', { eval_id: 'eval_1' });
      const r3 = await submitSelfEvaluation(companyRef, 'emp_1', { eval_id: 'eval_1', self_score: -1 });
      const r4 = await submitSelfEvaluation(companyRef, 'emp_1', { eval_id: 'eval_1', self_score: 101 });
      const r5 = await submitSelfEvaluation(companyRef, 'emp_1', { eval_id: 'eval_1', self_score: 'abc' });
      expect([r1.status, r2.status, r3.status, r4.status, r5.status]).toEqual([400, 400, 400, 400, 400]);
      expect(updateCount).toBe(0);
    });

    it('미존재 문서: 404 반환 및 쓰기 0회', async () => {
      const res = await submitSelfEvaluation(companyRef, 'emp_1', { eval_id: 'eval_none', self_score: 80 });
      expect(res.status).toBe(404);
      expect(updateCount).toBe(0);
    });

    it('권한 거부: 타인 평가 항목 제출 시 403 및 쓰기 0회', async () => {
      const res = await submitSelfEvaluation(companyRef, 'emp_other', { eval_id: 'eval_1', self_score: 80 });
      expect(res.status).toBe(403);
      expect(updateCount).toBe(0);
    });

    it('상태 거부: SELF_PENDING이 아닐 때 409 및 쓰기 0회', async () => {
      evalStore.get('eval_1').status = 'MANAGER_PENDING';
      const res = await submitSelfEvaluation(companyRef, 'emp_1', { eval_id: 'eval_1', self_score: 80 });
      expect(res.status).toBe(409);
      expect(res.error).toBe('이미 처리된 평가입니다.');
      expect(updateCount).toBe(0);
    });

    it('정상 제출: 자가평가 점수 저장 및 MANAGER_PENDING으로 상태 전이', async () => {
      const res = await submitSelfEvaluation(companyRef, 'emp_1', { eval_id: 'eval_1', self_score: 80, self_comment: '열심히 함' });
      expect(res.success).toBe(true);
      expect(updateCount).toBe(1);
      const ev = evalStore.get('eval_1');
      expect(ev.self_score).toBe(80);
      expect(ev.self_comment).toBe('열심히 함');
      expect(ev.status).toBe('MANAGER_PENDING');
    });

    it('동시 제출 방어: 동일 평가 2회 순차 호출 시 두 번째는 409 반환', async () => {
      const r1 = await submitSelfEvaluation(companyRef, 'emp_1', { eval_id: 'eval_1', self_score: 80 });
      expect(r1.success).toBe(true);
      const r2 = await submitSelfEvaluation(companyRef, 'emp_1', { eval_id: 'eval_1', self_score: 85 });
      expect(r2.status).toBe(409);
      expect(r2.error).toBe('이미 처리된 평가입니다.');
      expect(updateCount).toBe(1);
    });
  });

  describe('2. submitManagerEvaluation', () => {
    beforeEach(() => {
      evalStore.get('eval_1').status = 'MANAGER_PENDING';
      evalStore.get('eval_1').self_score = 80;
    });

    it('입력 검증 실패: manager_score 누락 또는 범위 초과 시 400', async () => {
      const r1 = await submitManagerEvaluation(companyRef, 'head_1', { eval_id: 'eval_1' });
      const r2 = await submitManagerEvaluation(companyRef, 'head_1', { eval_id: 'eval_1', manager_score: 110 });
      expect(r1.status).toBe(400);
      expect(r2.status).toBe(400);
      expect(updateCount).toBe(0);
    });

    it('권한 거부: 지정된 부서장(head_uid)이 아닐 경우 403', async () => {
      const res = await submitManagerEvaluation(companyRef, 'head_other', { eval_id: 'eval_1', manager_score: 85 });
      expect(res.status).toBe(403);
      expect(updateCount).toBe(0);
    });

    it('정상 제출: 부서장 점수 저장 및 EXECUTIVE_PENDING으로 상태 전이', async () => {
      const res = await submitManagerEvaluation(companyRef, 'head_1', { eval_id: 'eval_1', manager_score: 90, manager_comment: '우수함' });
      expect(res.success).toBe(true);
      expect(updateCount).toBe(1);
      const ev = evalStore.get('eval_1');
      expect(ev.manager_score).toBe(90);
      expect(ev.manager_actual_uid).toBe('head_1');
      expect(ev.status).toBe('EXECUTIVE_PENDING');
    });
  });

  describe('3. submitExecutiveEvaluation', () => {
    beforeEach(() => {
      const ev = evalStore.get('eval_1');
      ev.status = 'EXECUTIVE_PENDING';
      ev.self_score = 90;
      ev.manager_score = 90;
    });

    it('권한 거부: 지정된 executive_uid와 다른 임원 요청 시 403', async () => {
      const res = await submitExecutiveEvaluation(companyRef, 'exec_other', { rank: '이사' }, { eval_id: 'eval_1', executive_score: 90 });
      expect(res.status).toBe(403);
      expect(updateCount).toBe(0);
    });

    it('권한 거부: executive_uid 미지정이나 유저가 사원인 경우 403', async () => {
      evalStore.get('eval_1').executive_uid = null;
      const res = await submitExecutiveEvaluation(companyRef, 'user_emp', { rank: '사원', role: 'member' }, { eval_id: 'eval_1', executive_score: 90 });
      expect(res.status).toBe(403);
      expect(updateCount).toBe(0);
    });

    it('정상 제출: 등급(S) 및 가중총점 계산 후 COMPLETED 전이', async () => {
      const res = await submitExecutiveEvaluation(companyRef, 'exec_1', {}, { eval_id: 'eval_1', executive_score: 90, executive_comment: '최우수' });
      expect(res.success).toBe(true);
      expect(res.grade).toBe('S');
      expect(res.weighted_total_score).toBe(90);
      expect(updateCount).toBe(1);
      const ev = evalStore.get('eval_1');
      expect(ev.status).toBe('COMPLETED');
      expect(ev.grade).toBe('S');
    });

    it('정상 제출: executive_uid 미지정 시 지사 지점장 또는 이사 권한으로 평가 완료', async () => {
      evalStore.get('eval_1').executive_uid = null;
      const res = await submitExecutiveEvaluation(
        companyRef,
        'u_bm',
        { rank: '지점장', branch: '본사' },
        { eval_id: 'eval_1', executive_score: 70 }
      );
      expect(res.success).toBe(true);
      expect(res.grade).toBe('A');
      expect(updateCount).toBe(1);
    });
  });
});
