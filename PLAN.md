---
intent: "PGR158-FIX1: 조각 G1(PGR158-LVG, 커밋 25728657) 검수 불합격 2건을 고친다 — ① 휴가 훅 afterTransition·beforeCancel 이 계약과 달리 evaluationsResource 에도 붙었다(hr_approval_hr2.ts:112-113) ② reverseApprovedLeave 가 근태 잠금을 신청 행 잠금보다 먼저 잡아, 승인(행 먼저 → 근태 잠금)과 순서가 거꾸로라 같은 신청의 동시 승인·취소가 교착될 수 있고 비법정·USE 없는 취소도 근태 잠금을 잡는다"
risk: medium
bundle: "G1 검수 보정 — 같은 레인 lane/pgr158-lvg 에서 G1 병합 전에 고쳐야 해서 다른 계약에 묶을 수 없다. 두 줄 삭제·한 줄 이동과 재발 방지 단위 시험 1개"
owns:
  - src/server/resources/domains/hr_approval_hr2.ts
  - src/server/hr/leave/requestRules.ts
  - src/server/resources/domains/hr_approval_hr2.hooks.test.ts
  - REPORT_PGR158-FIX1.md
owns_source: "클로드 확인(A:/lanes/pgr158-lvg 25728657, 11-21). hr_approval_hr2.ts 는 192줄. 휴가 훅은 :18 leaveRequestsResource 안 :45-46 에 있고(맞음), :89 evaluationsResource 안 :112-113 에도 똑같은 두 줄 afterTransition: (ctx, row, _from, to) => afterLeaveTransition(...) 와 beforeCancel: (ctx, id) => reverseApprovedLeave(...) 이 있다(틀림 — G1 계약은 leaveRequestsResource 하나뿐이라고 적었다). requestRules.ts 는 114줄. reverseApprovedLeave 는 :95 에서 시작하고 :96 await lockAttendance(client, companyId); 가 :97 readLeaveRequest(FOR UPDATE) 보다 앞이다. 승인 경로는 transition/route.ts 의 UPDATE 가 신청 행을 먼저 잠근 뒤 afterLeaveTransition(:84-90) → applyApproval :74 lockAttendance 순서다. :105 if (!use.rows[0]) return; 다음 :106 await assertOpen(client, req.starts_on, req.ends_on); 이다. 같은 신청의 동시 취소 두 건은 :97 FOR UPDATE 가 줄 세우고 앞 건 커밋 뒤 뒤 건은 req.cancelled 로 :98 에서 돌아간다. 역분개 중복은 idempotency_key(reversal 접두사 + USE id)와 NOT EXISTS(:100-104)가 막는다. 단위 시험 모양은 src/server/resources/domains/hr_approval_shift.accrualRule.test.ts(자원 정의를 import 해 속성만 본다)."
tests_checked:
  - "tests/pg/pg_leave_request_rules.test.ts — 승인 휴가 취소 역분개 시험이 reverseApprovedLeave 를 탄다. 잠금 위치만 옮기므로 단언은 그대로다(verify 에 넣음, 고치지 않음)"
  - "tests/pg/pgr3_7_hr_flow.test.ts·pgr3_7_approval_flow.test.ts·pgr119_cancel_status_guard.test.ts — 범용 전이·취소를 탄다. 평가 전이·취소가 휴가 훅을 더는 부르지 않는다(verify 에 넣음, 고치지 않음)"
verify: npx vitest run src/server/resources/domains/hr_approval_hr2.hooks.test.ts src/server/resources/domains/hr_approval_shift.accrualRule.test.ts src/server/hr/leave/grants.test.ts src/server/modules/routeModuleMap.test.ts src/server/modules/routeModuleMap.registered.test.ts && npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_request_rules.test.ts tests/pg/pgr3_7_hr_flow.test.ts tests/pg/pgr3_7_approval_flow.test.ts tests/pg/pgr119_cancel_status_guard.test.ts tests/pg/w4_h_attendance_leave.test.ts tests/pg/pgr3_7_registry.test.ts tests/pg/pg_leave_read.test.ts tests/pg/pg_leave_balance.test.ts tests/pg/pg_leave_settings_adjust.test.ts tests/pg/pg_leave_accrual_cron.test.ts && npx tsc --noEmit -p tsconfig.json && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR158-FIX1 — G1 휴가 훅을 휴가 신청에만, 취소 잠금 순서 맞추기

## 할 일

### §1 실패하는 시험 먼저 — src/server/resources/domains/hr_approval_hr2.hooks.test.ts (새 파일)
아래 내용 그대로 만든다. 지금은 evaluationsResource 에 훅이 있어 둘째 it 이 빨갛다. 한 번 돌려 실패를 확인하고 REPORT 에 실패 줄을 적는다.

```ts
import { describe, expect, it } from 'vitest';
import * as hr2 from './hr_approval_hr2';

const resources = Object.entries(hr2).filter(([, v]) => typeof v === 'object' && v !== null && 'resourceType' in v);

describe('PGR158-FIX1 휴가 훅은 휴가 신청 자원에만', () => {
  it('leaveRequestsResource 는 afterTransition·beforeCancel 을 둘 다 가진다', () => {
    expect(typeof hr2.leaveRequestsResource.afterTransition).toBe('function');
    expect(typeof hr2.leaveRequestsResource.beforeCancel).toBe('function');
  });
  it('다른 자원(평가·채용 등)은 afterTransition·beforeCancel 이 없다', () => {
    const others = resources.filter(([name]) => name !== 'leaveRequestsResource');
    expect(others.length).toBeGreaterThan(3);
    for (const [name, def] of others) {
      expect({ name, after: 'afterTransition' in def, before: 'beforeCancel' in def }).toEqual({ name, after: false, before: false });
    }
  });
});
```

### §2 src/server/resources/domains/hr_approval_hr2.ts
- :89 `export const evaluationsResource: ResourceDef = {` 블록 안의 :112 `  afterTransition: (ctx, row, _from, to) => afterLeaveTransition(ctx.client, ctx.companyId, row.id, to),` 와 :113 `  beforeCancel: (ctx, id) => reverseApprovedLeave(ctx.client, ctx.companyId, id, ctx.input.reason),` 두 줄을 지운다. 그 블록의 다른 줄(:111 `  cancellable: true,`, :114 `};`)은 그대로 둔다.
- :45-46(leaveRequestsResource 안의 같은 두 줄)은 지우지 않는다. import 줄(:4)도 그대로 둔다.
- 바꾼 뒤 190줄이다.

### §3 src/server/hr/leave/requestRules.ts — reverseApprovedLeave 잠금 위치
- :96 `  await lockAttendance(client, companyId);` 를 지운다.
- :105 `  if (!use.rows[0]) return;` 바로 다음 줄(:106 `  await assertOpen(client, req.starts_on, req.ends_on);` 앞)에 `  await lockAttendance(client, companyId);` 를 넣는다. 결과 순서: readLeaveRequest(FOR UPDATE) → 취소됨·비법정이면 return → USE 조회 → 없으면 return → lockAttendance → assertOpen → 역분개 INSERT.
- 줄 수는 114 그대로다. 함수의 다른 줄, assertSubmittable·applyApproval·afterLeaveTransition 은 바꾸지 않는다.

### §4 확인·보고·커밋
- verify 를 포그라운드로 한 번 돌린다.
- REPORT_PGR158-FIX1.md: §1 실패 확인 줄, 바꾼 줄(파일:줄 전·후), `wc -l` 세 파일, verify 끝 15줄과 exit code.

## 허용
- owns 의 4개 파일만 고친다. verify exit 0 이면 아래 한 줄로 커밋한다.
git commit -m "fix(hr): PGR158-FIX1 휴가 훅은 휴가 신청 자원에만, 승인 휴가 취소는 행 잠금 뒤 근태 잠금"

## 보고
1. 수정한 파일과 `wc -l`
2. verify 출력 끝 15줄과 exit code
3. `git log -1 --stat`

## 금지
- leaveRequestsResource 의 훅 두 줄(:45-46)·import(:4)를 지우는 것 금지. 훅을 다른 자원에 옮기는 것 금지.
- reverseApprovedLeave 에서 lockAttendance 를 아예 빼는 것 금지(§3 위치로 옮기기만). assertOpen·역분개 INSERT·NOT EXISTS 조건을 바꾸는 것 금지.
- §1 시험의 it 이름·expect 를 바꾸거나 지우거나 skip 하는 것 금지. tests/pg 의 시험 수정 금지. 기능 삭제·503 대체 금지.
- `as any` 금지. 새 코드에 `userId`·`companyCode`·`createdAt`·`updatedAt`·`isDeleted` 식별자 금지(eslint.config.mjs:41-63). eslint-disable 금지.
- 운영 DB·push 금지. owns 밖 파일 수정 금지. BOM 금지.
