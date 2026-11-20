---
intent: "PGR152-LVB: PG 연차 발생 기능(설계 pg-leave-accrual SPEC §9 조각 B) — 범용 경로 /api/v2/resources/leave-policies 의 accrual_rule 을 빈 객체만 받게 잠가, 법정 정책 모양(v1·HOUR·STATUTORY_*)을 범용 생성·수정으로 만들거나 바꿀 수 없게 한다"
risk: medium
bundle: "SPEC §9 조각 B — 범용 경로 accrual_rule 잠금은 A(스키마)·C(읽기 모듈)와 파일이 겹치지 않게 따로 두어 병렬로 돈다. 바뀌는 줄이 한 줄이라 다른 조각에 넣으면 owns 가 겹친다"
owns:
  - src/server/resources/domains/hr_approval_shift.ts
  - src/server/resources/domains/hr_approval_shift.accrualRule.test.ts
  - REPORT_PGR152-LVB.md
owns_source: "클로드 확인(A:/lanes/pgr35-all 6f197668, 11-20). src/server/resources/domains/hr_approval_shift.ts:51-59 policyCreate, :55 accrual_rule: f.rec(), :61-73 leavePoliciesResource — updateSchema 는 :66-69 에서 policyCreate.pick(name·accrual_rule·valid_to).partial().strict() 라 :55 를 바꾸면 수정 스키마도 같이 바뀐다. f.rec 정의 src/server/resources/domains/hr_approval_fields.ts:23(z.record — 다른 자원도 쓰므로 그대로 둔다), nullable :30(optional().nullable()). ResourceDef 타입 src/server/resources/types.ts(createSchema 는 ZodObject, updateSchema 는 optional). leavePoliciesResource 를 읽는 곳: src/server/resources/domains/hr_approval.ts(묶음 등록), src/server/modules/resourceModuleMap.ts, src/hooks/hr/hrResourceTypes.ts, 화면 src/components/hr/LeavePolicyPanel.tsx:10·HrLeaveFormModal.tsx:23 은 목록 읽기만 하고 정책을 POST 하지 않는다. tests/pg 의 leave_policy 생성은 전부 SQL INSERT 로 '{}' 를 넣는다(tests/pg/fixtures/pgr5_attendance_fixture.ts:67 seedScenario 등) — 범용 경로로 정책을 만드는 시험 0건(grep 'leave-policies' tests). tests/pg/pgr3_7_registry.test.ts:60-110 ⓔ 는 createSchema 필수 키 = NOT NULL·기본값 없는 열을 대조한다 — z.object({}).strict() 는 optional 이 아니라 accrual_rule 은 계속 필수다."
tests_checked:
  - "tests/pg/pgr3_7_registry.test.ts — ⓑ 스키마 키가 표 열과 맞는지, ⓔ 필수 키 대조. accrual_rule 키는 그대로 있고 필수도 그대로라 통과해야 한다(verify 에 넣음)"
  - "tests/pg/pgr3_7_hr_flow.test.ts·w4_h_attendance_leave.test.ts — 인사 흐름·휴가 회귀. 정책은 SQL '{}' INSERT 로 만든다(verify 에 넣음)"
  - "src/components/hr/__tests__/hrLeave.ui.test.tsx — 화면 시험, leave-policies 목록 읽기만 함. 스키마와 무관(verify 밖, 고치지 않는다)"
  - "src/server/modules/routeModuleMap.registered.test.ts·tests/pg/pgr3_0_registry.test.ts — 자체 가짜 자원을 써서 이 파일과 무관(확인만)"
verify: npx vitest run src/server/resources/domains/hr_approval_shift.accrualRule.test.ts && npx vitest run -c vitest.pg.config.mts tests/pg/pgr3_7_registry.test.ts tests/pg/pgr3_7_hr_flow.test.ts tests/pg/w4_h_attendance_leave.test.ts && npx tsc --noEmit -p tsconfig.json && node scripts/harness/line-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR152-LVB — 범용 leave-policies 의 accrual_rule 은 빈 객체만

설계: A:/lanes/_drafts/design/pg-leave-accrual/SPEC.md §1(법정 정책은 전용 API 로만)·§8 B. 사장님 승인 11-20 21:50(SPEC §10-1).

## 할 일

### §1 실패하는 시험 먼저 — 새 파일 src/server/resources/domains/hr_approval_shift.accrualRule.test.ts

아래를 그대로 만든다. 지금 코드(`f.rec()`)에서는 '법정 v1·모르는 키는 실패' 단언들이 빨갛다. 만든 뒤 한 번 돌려 실패를 확인하고 REPORT 에 실패 줄 수를 적는다.

```ts
import { describe, expect, it } from 'vitest';
import { leavePoliciesResource } from './hr_approval_shift';

const base = { code: 'ANNUAL_X', name: '연차', valid_from: '2026-01-01' };
const statutory = { v: 1, unit: 'HOUR', accrual: 'STATUTORY_ANNUAL' };

describe('PGR152 leave-policies accrual_rule 는 빈 객체만', () => {
  it('생성: {} 만 통과, 법정 v1·모르는 키·배열·누락은 실패', () => {
    const create = leavePoliciesResource.createSchema;
    expect(create.safeParse({ ...base, accrual_rule: {} }).success).toBe(true);
    expect(create.safeParse({ ...base, accrual_rule: statutory }).success).toBe(false);
    expect(create.safeParse({ ...base, accrual_rule: { foo: 1 } }).success).toBe(false);
    expect(create.safeParse({ ...base, accrual_rule: [] }).success).toBe(false);
    expect(create.safeParse(base).success).toBe(false);
  });

  it('수정: 없거나 {} 면 통과, 법정 v1·모르는 키는 실패', () => {
    const update = leavePoliciesResource.updateSchema;
    if (!update) throw new Error('updateSchema 없음');
    expect(update.safeParse({ name: '연차2' }).success).toBe(true);
    expect(update.safeParse({ accrual_rule: {} }).success).toBe(true);
    expect(update.safeParse({ accrual_rule: statutory }).success).toBe(false);
    expect(update.safeParse({ accrual_rule: { accrual: 'STATUTORY_MONTHLY' } }).success).toBe(false);
  });
});
```

### §2 src/server/resources/domains/hr_approval_shift.ts:55 한 줄 바꾸기

- `policyCreate` 안의 `    accrual_rule: f.rec(),` 를 `    accrual_rule: z.object({}).strict(),` 로 바꾼다(:1 에 `import { z } from 'zod';` 가 이미 있다).
- :66-69 updateSchema 는 `policyCreate.pick(...)` 이라 손대지 않아도 같이 바뀐다. 이 파일의 다른 줄은 바꾸지 않는다.

### §3 확인·보고·커밋

- verify 를 포그라운드로 한 번에 돌린다. 하나라도 실패하면 고친 뒤 처음부터 다시 돌린다.
- REPORT_PGR152-LVB.md 에 쓴다: ① §1 시험을 §2 전에 돌렸을 때의 실패 수 ② verify 명령마다 마지막 요약 줄 ③ `git diff --stat` ④ "남은 막음" 표 — 없음.
- 아래 커밋을 한 번 한다(두 파일 + REPORT, PLAN.md 제외):

git commit -m "feat(hr): PGR152 범용 leave-policies accrual_rule 은 빈 객체만 — 법정 정책은 전용 API 로"

## 허용

- §1 시험 파일 새로 만들기, §2 의 한 줄 바꾸기, REPORT 쓰기, §3 의 커밋 한 번.

## 금지

- src/server/resources/domains/hr_approval_fields.ts:23 의 f.rec 정의 수정 금지(다른 자원이 쓴다).
- accrual_rule 을 policyCreate 에서 빼거나 optional 로 만드는 것 금지 — tests/pg/pgr3_7_registry.test.ts:60-110 ⓔ 가 필수 키를 대조한다. updateSchema 의 pick 목록(:66-69)에서 accrual_rule 을 빼는 것도 금지.
- 시험 단언(toBe(true)·toBe(false))을 바꾸거나 지우거나 it.skip 하는 것 금지. 기능 삭제·503 대체 금지.
- 운영 DB·push 금지. owns 밖 파일 수정 금지. PLAN.md:1 수정 금지. BOM 금지.
