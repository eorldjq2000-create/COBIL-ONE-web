---
intent: "PGR97B-AUTH-APPROVAL: 결재 7개 파일이 v2 를 전역 fetch 로 부르며 Authorization 헤더를 안 붙여 v2 서버가 401 을 준다. 표에 적은 12줄의 fetch 를 PGR96 공통 함수 v2AuthFetch 로 바꾼다"
risk: medium
base: "b5fe1d5e"
owns:
  - src/components/approval/approval-form/useApprovalFormData.ts
  - src/components/approval/ApprovalFormManage.tsx
  - src/components/approval/form-manage/ApprovalFormCreateModal.tsx
  - src/components/approval/form-manage/ApprovalFormEditLineModal.tsx
  - src/hooks/approval-dashboard/approvalActions.ts
  - src/hooks/approval-dashboard/approvalProcessActions.ts
  - src/hooks/approval-dashboard/approvalWithdrawActions.ts
  - src/components/approval/__tests__/w4ApprovalDetailActions.ui.test.tsx
  - REPORT_PGR97B-AUTH-APPROVAL.md
owns_source: "클로드 grep 재확인(rebuild/pgr35-all). 바꾸는 줄은 아래 표의 12줄뿐이고 모두 전역 fetch 로 /api/v2 를 부르는 줄이다. 새 시험 케이스는 w4ApprovalDetailActions.ui.test.tsx 하나에 넣는다. 공통 함수 src/lib/v2/authFetch.ts 는 읽기만 한다."
tests_checked:
  - "이 7개 파일을 import 하는 시험: src/hooks/approval-dashboard/approvalActions.test.ts(:28-29 가 headers 를 일반 객체로 읽음 — v2AuthFetch 가 일반 객체를 유지하므로 수정 없이 통과해야 함), src/hooks/approval/useApprovalWithdraw.test.ts, src/components/approval/__tests__/w4ApprovalFormSubmit.ui.test.tsx, w4ApprovalFormManage.ui.test.tsx, w4ApprovalDetailActions.ui.test.tsx. 전부 verify 에 넣는다"
verify: npx tsc --noEmit -p . && npx vitest run src/hooks/approval-dashboard src/hooks/approval && npx vitest run -c vitest.ui.config.mts src/components/approval && node scripts/harness/line-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR97B-AUTH-APPROVAL — 결재 v2 호출에 인증 붙이기

## 확정 사실

- v2 서버는 Authorization Bearer 헤더가 없으면 401(src/server/http/defineRoute.ts:24-26). 미들웨어는 /api 를 건너뛴다(src/proxy.ts:173). 아래 12줄은 헤더 없이 보낸다.
- 공통 함수 `v2AuthFetch(input: string, init?: RequestInit): Promise<Response>`(src/lib/v2/authFetch.ts, PGR96)는 Supabase 접근 토큰을 붙이고 Response 를 그대로 돌려준다. 세션이 없으면 받은 인자를 그대로 넘긴다. 일반 객체 headers 는 일반 객체로 둔다.
- 시험 도우미 `fakeAuth(token)`(src/lib/v2/__tests__/fixtures.ts:4) 의 `.provider` 를 `setAuthProviderForTest`(src/lib/v2/auth.ts:16) 에 넘기면 그 토큰의 세션이 생기고 되돌림 함수를 돌려준다.

## 바꿀 줄 (12줄, 이 줄의 `fetch(` 만 `v2AuthFetch(` 로)

| 파일 | 줄 |
|---|---|
| src/components/approval/approval-form/useApprovalFormData.ts | :42 |
| src/components/approval/ApprovalFormManage.tsx | :33, :84 |
| src/components/approval/form-manage/ApprovalFormCreateModal.tsx | :38, :75 |
| src/components/approval/form-manage/ApprovalFormEditLineModal.tsx | :40, :77 |
| src/hooks/approval-dashboard/approvalActions.ts | :118, :138 |
| src/hooks/approval-dashboard/approvalProcessActions.ts | :93 |
| src/hooks/approval-dashboard/approvalWithdrawActions.ts | :30, :73 |

## 할 일

### §0 실패하는 시험 먼저 — src/components/approval/__tests__/w4ApprovalDetailActions.ui.test.tsx

:77 시험('should process approve and withdraw via v2 act endpoint') 바로 아래에 새 시험 'v2 act 호출에 Supabase Bearer 를 붙인다' 를 넣는다.
- 맨 위 import 에 `import { setAuthProviderForTest } from '@/lib/v2/auth';`, `import { fakeAuth } from '@/lib/v2/__tests__/fixtures';` 추가.
- 시작에서 `const restore = setAuthProviderForTest(fakeAuth('tok-appr').provider);`, try/finally 로 끝에서 `restore()`.
- `processApprovalDocAction(sampleDoc.id, 'APPROVED', '승인합니다.', [sampleDoc], approverUser)` 와 `withdrawApprovalDocAction(sampleDoc.id, [sampleDoc], drafterUser, '회수합니다.')` 를 부른다.
- 단언: `fetchMock.mock.calls` 중 첫 인자가 `'/api/v2/engines/approval/act'` 인 호출이 2개 이상이고, 각 호출의 두 번째 인자 init 에서 `new Headers(init.headers).get('Authorization')` 가 `'Bearer tok-appr'`.
- §1 전에 이 시험이 실패하는 것을 확인하고 보고서에 적는다.

### §1 표의 줄 교체

- 표의 각 줄에서 `fetch(` 를 `v2AuthFetch(` 로만 바꾼다. 인자·헤더·본문·await 는 그대로. approvalActions.ts:138 은 재시도 호출이므로 :118 과 똑같이 바꾼다.
- 각 파일 import 끝에 `import { v2AuthFetch } from '@/lib/v2/authFetch';` 한 줄을 넣는다.
- 파일마다 `v2AuthFetch(` 개수가 표의 줄 수와 같아야 한다. 보고서에 파일별 개수를 적는다.

### §2 보고서·커밋

REPORT_PGR97B-AUTH-APPROVAL.md 에 §0 실패 출력 요약, 파일별 개수, verify 각 명령 결과. 바뀐 파일 전부와 보고서를 한 커밋으로 `git commit -m "PGR97B-AUTH-APPROVAL: 결재 v2 호출 Supabase 인증"`.

## 금지

- 표에 없는 줄을 바꾸지 마라(src/hooks/approval-dashboard/approvalActions.ts:118).
- 호출부에서 토큰을 직접 꺼내 헤더를 손으로 만들지 마라 — v2AuthFetch 하나로만(src/lib/v2/authFetch.ts:1).
- headers 를 Headers 인스턴스로 바꾸는 등 헤더 조립 방식을 바꾸지 마라 — 시험이 일반 객체로 읽는다(src/hooks/approval-dashboard/approvalActions.test.ts:28).
- 기존 시험의 단언을 지우거나 느슨하게 바꾸지 마라. §0 의 새 케이스 추가만 허용한다(src/components/approval/__tests__/w4ApprovalDetailActions.ui.test.tsx:77).
- src/lib/v2/** 를 고치지 마라. 백그라운드 실행·push·배포 금지(PLAN.md:1).
