---
intent: "PGR141-ECOFX: ERP 참조 분석(SYNTHESIS·modules/README)에서 확인된 결함 2건을 고친다. §1 Firestore 운영 경로 ECO(설계변경) 상태 변경이 현재 상태를 보지 않아 DRAFT 에서 결재 없이 바로 APPROVED 가 되고, 작성자 본인이 자기 ECO 를 승인할 수 있다(APPROVED 는 applyEffectiveEcos 배치가 BOM 자재를 바꾸는 근거라 무결성 구멍). §2 외환차손익 계정 코드가 fxGainLossCalculator(907/952, 계정과목표와 일치)와 multiCurrencyEngine(9100/9400·9110/9410, 계정과목표에 없음)로 갈라져 있다"
risk: medium
base: 9ef9720d
bundle: "ERP 분석 결함 중 작은 것 2건을 한 계약으로 묶음 — §1 ECO 상태 전이, §2 환차 계정 코드"
owns:
  - src/lib/production/ecos/ecoTransition.ts
  - src/lib/production/ecos/ecoTransition.test.ts
  - src/services/production/ecos/ecoService.ts
  - src/services/production/ecos/ecoService.test.ts
  - src/app/api/production/ecos/[id]/approve/route.ts
  - src/app/api/production/ecos/[id]/route.ts
  - src/app/api/production/ecos/routesSub.test.ts
  - src/lib/finance/multiCurrencyEngine.ts
  - src/lib/finance/multiCurrencyEngine.test.ts
  - src/types/multiCurrency.ts
  - src/lib/finance/fxGainLossCalculator.ts
  - REPORT.md
owns_source: "클로드 확인(9ef9720d, 11-20). updateEcoStatus 호출부 전부(grep): src/app/api/production/ecos/[id]/approve/route.ts:46·:58·:67, src/app/api/production/ecos/[id]/route.ts:72, 시험 src/services/production/ecos/ecoService.test.ts:127·:131, 목 src/app/api/production/ecos/routesSub.test.ts:9·:24·:71. 정의 src/services/production/ecos/ecoService.ts:92-111(상태 확인·트랜잭션 없음). 작성자 필드는 created_by(ecoService.ts:47, types.ts EcoDoc created_by?: string). apiError(src/lib/apiErrorResponse.ts:4)는 세 번째 인자 status 가 4xx 면 error.message 를 그대로 보여 준다. 환차: multiCurrencyEngine 의 두 함수는 운영 호출부가 없고(시험만), 계정과목표 src/lib/finance/accountChart.ts:44(907 외환차익)·:66(952 외환차손), src/lib/defaultAccounts.ts:56·:58(907·952 가 '외환 거래 및 환평가' 이익·손실)이라 환산손익도 907/952 다"
tests_checked:
  - "routesSub.test.ts:58-72 와 ecoService.test.ts:104-136 은 지금의 결함(DRAFT→APPROVED 직행, APPROVED→REJECTED)을 정답으로 고정하고 있어 이 계약에서 아래 지정대로 바꾼다. 다른 시험은 ecoService·두 ECO 라우트를 import 하지 않는다(grep). multiCurrencyEngine 을 import 하는 시험은 multiCurrencyEngine.test.ts 하나"
verify: npx vitest run src/lib/production/ecos src/services/production/ecos src/app/api/production/ecos src/lib/finance/multiCurrencyEngine.test.ts src/lib/finance/fxGainLossCalculator.test.ts src/lib/finance/finance.test.ts && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && npx tsc --noEmit -p tsconfig.json && node scripts/harness/line-guard.mjs && npm run lint
attempt: 1
prior_failure:
  - none
open:
  - none
---

# PGR141-ECOFX — ECO 상태 전이 막기 · 환차 계정 코드 통일

## 할 일

### §1-1 실패하는 시험 먼저 — 새 파일 `src/lib/production/ecos/ecoTransition.test.ts`

```ts
import { describe, expect, it } from 'vitest';
import { assertEcoTransition, EcoTransitionError } from './ecoTransition';

describe('ECO 상태 전이 규칙', () => {
  it('정상 흐름 DRAFT→REVIEW→APPROVED 와 REVIEW→REJECTED, REJECTED→DRAFT 는 통과한다', () => {
    expect(() => assertEcoTransition({ from: 'DRAFT', to: 'REVIEW', actorUid: 'a', createdBy: 'a' })).not.toThrow();
    expect(() => assertEcoTransition({ from: 'REVIEW', to: 'APPROVED', actorUid: 'b', createdBy: 'a' })).not.toThrow();
    expect(() => assertEcoTransition({ from: 'REVIEW', to: 'REJECTED', actorUid: 'a', createdBy: 'a' })).not.toThrow();
    expect(() => assertEcoTransition({ from: 'REJECTED', to: 'DRAFT', actorUid: 'a', createdBy: 'a' })).not.toThrow();
  });

  it('결재를 건너뛰는 DRAFT→APPROVED 는 409 ECO_STATE_INVALID', () => {
    try {
      assertEcoTransition({ from: 'DRAFT', to: 'APPROVED', actorUid: 'b', createdBy: 'a' });
      throw new Error('통과하면 안 된다');
    } catch (e) {
      expect(e).toBeInstanceOf(EcoTransitionError);
      expect((e as EcoTransitionError).code).toBe('ECO_STATE_INVALID');
      expect((e as EcoTransitionError).status).toBe(409);
    }
  });

  it('손으로 EFFECTIVE 로 바꾸거나 APPROVED·EFFECTIVE 에서 되돌리는 것은 모두 409', () => {
    for (const [from, to] of [['APPROVED', 'EFFECTIVE'], ['APPROVED', 'REJECTED'], ['EFFECTIVE', 'DRAFT'], ['DRAFT', 'EFFECTIVE'], ['REVIEW', 'DRAFT']] as const) {
      expect(() => assertEcoTransition({ from, to, actorUid: 'b', createdBy: 'a' })).toThrow(EcoTransitionError);
    }
  });

  it('작성자 본인의 승인은 403 ECO_SELF_APPROVAL', () => {
    try {
      assertEcoTransition({ from: 'REVIEW', to: 'APPROVED', actorUid: 'a', createdBy: 'a' });
      throw new Error('통과하면 안 된다');
    } catch (e) {
      expect(e).toBeInstanceOf(EcoTransitionError);
      expect((e as EcoTransitionError).code).toBe('ECO_SELF_APPROVAL');
      expect((e as EcoTransitionError).status).toBe(403);
    }
  });
});
```

### §1-2 새 파일 `src/lib/production/ecos/ecoTransition.ts` (이 내용 그대로)

```ts
import type { EcoStatus } from './types';

// EFFECTIVE 는 applyEffectiveEcos 배치만 만든다(BOM 자재 반영과 함께). 손으로 바꾸는 전이는 없다.
export const ECO_TRANSITIONS: Record<EcoStatus, readonly EcoStatus[]> = {
  DRAFT: ['REVIEW'],
  REVIEW: ['APPROVED', 'REJECTED'],
  APPROVED: [],
  EFFECTIVE: [],
  REJECTED: ['DRAFT'],
};

type EcoTransitionCode = 'ECO_STATE_INVALID' | 'ECO_SELF_APPROVAL' | 'ECO_NOT_FOUND';

const MESSAGES: Record<EcoTransitionCode, string> = {
  ECO_STATE_INVALID: '현재 상태에서는 이 단계로 바꿀 수 없습니다.',
  ECO_SELF_APPROVAL: '요청자 본인은 승인할 수 없습니다. 다른 담당자가 승인해야 합니다.',
  ECO_NOT_FOUND: '해당 ECO 문서를 찾을 수 없습니다.',
};

export class EcoTransitionError extends Error {
  readonly code: EcoTransitionCode;
  readonly status: 403 | 404 | 409;
  constructor(code: EcoTransitionCode, status: 403 | 404 | 409) {
    super(MESSAGES[code]);
    this.name = 'EcoTransitionError';
    this.code = code;
    this.status = status;
  }
}

export function assertEcoTransition(p: { from: EcoStatus; to: EcoStatus; actorUid: string; createdBy?: string | null }): void {
  if (!(ECO_TRANSITIONS[p.from] ?? []).includes(p.to)) throw new EcoTransitionError('ECO_STATE_INVALID', 409);
  if (p.to === 'APPROVED' && p.createdBy && p.createdBy === p.actorUid) {
    throw new EcoTransitionError('ECO_SELF_APPROVAL', 403);
  }
}
```

### §1-3 `src/services/production/ecos/ecoService.ts:92-111` updateEcoStatus 를 트랜잭션 + 전이 확인으로

- 파일 위 import 에 `import { assertEcoTransition, EcoTransitionError } from '@/lib/production/ecos/ecoTransition';` 를 더한다.
- `options` 를 필수로 바꾸고 `actor_uid: string` 을 넣는다: `options: { actor_uid: string; rejection_reason?: string; approval_doc_id?: string }`.
- 본문의 마지막 줄 `await docRef.update(updatePayload);` 를 아래로 바꾼다(updatePayload 만드는 줄은 그대로):

```ts
  await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(docRef);
    if (!snap.exists) throw new EcoTransitionError('ECO_NOT_FOUND', 404);
    const current = snap.data() as Partial<EcoDoc>;
    assertEcoTransition({ from: current.status as EcoStatus, to: status, actorUid: options.actor_uid, createdBy: current.created_by });
    tx.update(docRef, updatePayload);
  });
```
- `EcoDoc` 가 import 목록(파일 2번째 줄)에 이미 있다. `applyEffectiveEcos`(ecoService.ts:113-179)는 바꾸지 않는다.

### §1-4 두 라우트 호출부

`src/app/api/production/ecos/[id]/approve/route.ts`
- import 에 `import { EcoTransitionError } from '@/lib/production/ecos/ecoTransition';` 추가.
- :46 SUBMIT 호출의 options 를 `{ actor_uid: uid, approval_doc_id: generatedApprovalId }` 로.
- :58 `await updateEcoStatus(adminDb, company_code, id, 'APPROVED');` → `await updateEcoStatus(adminDb, company_code, id, 'APPROVED', { actor_uid: uid });`
- :67 REJECT 호출의 options 를 `{ actor_uid: uid, rejection_reason: reason || '반려되었습니다.' }` 로.
- catch 의 `return apiError(error);` → `return apiError(error, undefined, error instanceof EcoTransitionError ? error.status : 500);`

`src/app/api/production/ecos/[id]/route.ts` (PATCH)
- import 에 같은 EcoTransitionError import 추가.
- :72 호출을 `await updateEcoStatus(adminDb, company_code, id, status, { actor_uid: uid, rejection_reason, approval_doc_id });` 로.
- PATCH 함수의 catch `return apiError(error);` 를 approve 라우트와 같은 줄로. GET 함수의 catch 는 그대로 둔다.

### §1-5 기존 시험 고치기 (결함을 정답으로 고정하던 부분)

`src/app/api/production/ecos/routesSub.test.ts`
- :60 `mocks.getEco.mockResolvedValue({ id: 'ECO_1', status: 'DRAFT' });` 의 `'DRAFT'` 를 `'REVIEW'` 로(결재 상신된 문서를 승인하는 정상 경로).
- :71 단언에 다섯째 인자를 더한다: `expect(mocks.updateEcoStatus).toHaveBeenCalledWith(expect.anything(), 'COMP_A', 'ECO_1', 'APPROVED', { actor_uid: 'u-1' });`
- 같은 describe('POST /api/production/ecos/[id]/approve') 안, 기존 it 바로 뒤에 새 it 2개를 넣는다. 파일 맨 위 import 블록(:40 `approvePost` import 근처)에 `import { EcoTransitionError } from '@/lib/production/ecos/ecoTransition';` 추가:

```ts
    it('전이 규칙 위반은 409 로 돌려준다', async () => {
      mocks.getEco.mockResolvedValue({ id: 'ECO_1', status: 'DRAFT' });
      mocks.updateEcoStatus.mockRejectedValueOnce(new EcoTransitionError('ECO_STATE_INVALID', 409));
      const res = await approvePost(
        new NextRequest('http://localhost/api/production/ecos/ECO_1/approve', {
          method: 'POST',
          body: JSON.stringify({ action: 'APPROVE' })
        }),
        { params: Promise.resolve({ id: 'ECO_1' }) }
      );
      expect(res.status).toBe(409);
      expect((await res.json()).error).toBe('현재 상태에서는 이 단계로 바꿀 수 없습니다.');
    });

    it('작성자 본인 승인은 403 으로 돌려준다', async () => {
      mocks.getEco.mockResolvedValue({ id: 'ECO_1', status: 'REVIEW', created_by: 'u-1' });
      mocks.updateEcoStatus.mockRejectedValueOnce(new EcoTransitionError('ECO_SELF_APPROVAL', 403));
      const res = await approvePost(
        new NextRequest('http://localhost/api/production/ecos/ECO_1/approve', {
          method: 'POST',
          body: JSON.stringify({ action: 'APPROVE' })
        }),
        { params: Promise.resolve({ id: 'ECO_1' }) }
      );
      expect(res.status).toBe(403);
    });
```

`src/services/production/ecos/ecoService.test.ts`
- beforeEach 의 `mockDb = {` 안 `collection: (col: string) => createColRef(col),` 줄 바로 뒤에 한 줄:
  `      runTransaction: vi.fn(async (fn: any) => fn({ get: (ref: any) => ref.get(), update: (ref: any, data: any) => ref.update(data) })),`
- it('creates ECO in DRAFT and handles status updates') 의 :127-133 (APPROVED 로 바꾸는 줄부터 REJECTED 단언 줄까지)을 아래로 바꾼다. createEco 를 'user1' 이 만들었다(:105 근처 `createEco(mockDb, 'COMP_A', 'user1', ...)`):

```ts
      await expect(updateEcoStatus(mockDb, 'COMP_A', ecoId, 'APPROVED', { actor_uid: 'user2' }))
        .rejects.toMatchObject({ code: 'ECO_STATE_INVALID', status: 409 });
      expect((await getEco(mockDb, 'COMP_A', ecoId))?.status).toBe('DRAFT');

      await updateEcoStatus(mockDb, 'COMP_A', ecoId, 'REVIEW', { actor_uid: 'user1', approval_doc_id: 'APP_123' });
      await expect(updateEcoStatus(mockDb, 'COMP_A', ecoId, 'APPROVED', { actor_uid: 'user1' }))
        .rejects.toMatchObject({ code: 'ECO_SELF_APPROVAL', status: 403 });

      await updateEcoStatus(mockDb, 'COMP_A', ecoId, 'APPROVED', { actor_uid: 'user2' });
      const approved = await getEco(mockDb, 'COMP_A', ecoId);
      expect(approved?.status).toBe('APPROVED');
      expect(approved?.approval_doc_id).toBe('APP_123');

      await expect(updateEcoStatus(mockDb, 'COMP_A', ecoId, 'REJECTED', { actor_uid: 'user2', rejection_reason: '비용 초과' }))
        .rejects.toMatchObject({ code: 'ECO_STATE_INVALID' });
      expect((await getEco(mockDb, 'COMP_A', ecoId))?.status).toBe('APPROVED');
```
- 같은 describe 안, 위 it 바로 뒤에 새 it 하나:

```ts
    it('결재 중인 ECO 는 반려되고 반려 사유가 남는다', async () => {
      docStore.set('Companies/COMP_A/Ecos/ECO_R', { status: 'REVIEW', created_by: 'user1' });
      await updateEcoStatus(mockDb, 'COMP_A', 'ECO_R', 'REJECTED', { actor_uid: 'user2', rejection_reason: '비용 초과' });
      const rejected = docStore.get('Companies/COMP_A/Ecos/ECO_R');
      expect(rejected.status).toBe('REJECTED');
      expect(rejected.rejection_reason).toBe('비용 초과');
    });

    it('없는 ECO 는 404 ECO_NOT_FOUND', async () => {
      await expect(updateEcoStatus(mockDb, 'COMP_A', 'NOPE', 'REVIEW', { actor_uid: 'user1' }))
        .rejects.toMatchObject({ code: 'ECO_NOT_FOUND', status: 404 });
    });
```

### §2 환차 계정 코드를 계정과목표(907/952)로 통일

- `src/lib/finance/multiCurrencyEngine.ts:77` `'9100'` → `'907'`, `'9400'` → `'952'`.
- `src/lib/finance/multiCurrencyEngine.ts:134` `'9110'` → `'907'`, `'9410'` → `'952'`.
- `src/types/multiCurrency.ts:23` `account_code: '9100' | '9400' | '0000';` → `account_code: '907' | '952' | '0000';`
- `src/types/multiCurrency.ts:50` `account_code: '9110' | '9410' | '0000';` → `account_code: '907' | '952' | '0000';`
- `src/lib/finance/multiCurrencyEngine.test.ts:64` `toBe('9100')` → `toBe('907')`, `:90` `toBe('9400')` → `toBe('952')` (계정과목표 코드로 기대값을 바로잡는 것이 이 계약의 목적이다).
- `src/lib/finance/multiCurrencyEngine.test.ts` 의 describe('calculateValuationFxGainLoss (기말 외화환산)') 안, :137 `expect(result.journalEntry.account_title).toBe('외화환산이익(영업외수익)');` 바로 뒤에 한 줄 추가: `      expect(result.journalEntry.account_code).toBe('907');`
- `src/lib/finance/fxGainLossCalculator.ts:19` 주석 `('9100' 외환차익, '9400' 외환차손)` → `('907' 외환차익, '952' 외환차손 — 계정과목표 accountChart.ts)`. 코드 줄은 바꾸지 않는다.
- account_title·voucher_type 문자열은 바꾸지 않는다.

### §3 커밋·보고서

git commit -m "PGR141-ECOFX: ECO 상태 전이·본인 승인 막기, 환차 계정 코드 907/952 통일"

- `git add` 는 owns 의 소스·시험 파일만(REPORT.md 제외). REPORT.md 에 verify 출력 마지막 30줄과 바꾼 파일 목록.

## 허용

- 위 §1~§3 의 변경, 새 파일 2개, 커밋 1개, REPORT.md 작성.

## 금지

- src/services/production/ecos/ecoService.ts:113 applyEffectiveEcos 를 바꾸지 마라.
- 시험 이름·기존 단언을 지우거나 skip·todo 로 바꾸지 마라. §1-5 에 적은 줄 말고 기존 expect 를 고치지 마라. 시간 제한을 바꾸지 마라.
- src/lib/finance/fxGainLossCalculator.ts:59 코드 줄과 src/app/api/trade/collections/route.ts:103 의 907/952 를 바꾸지 마라(이미 맞다).
- 권한 확인 src/app/api/production/ecos/[id]/approve/route.ts:27 checkWritePermission 을 지우거나 옮기지 마라.
- `--no-verify` 금지, 백그라운드 실행 금지.
