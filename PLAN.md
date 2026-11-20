---
intent: "PGR140-PUSHFIX: 15차 push 를 막은 모바일 결재 화면 시험 4건을 고친다. PGR137 이 useMobileApproval.ts:33 의 현재 사용자를 appUser.member_id 로 바꿨는데 이 시험의 가짜 사용자에는 uid 만 있어 내 차례 문서가 0건이 됐다. 가짜 사용자에 member_id 를 넣는다"
risk: low
base: 428dd534
bundle: "15차 push 차단 해제 전용 — push 를 바로 다시 해야 해서 다른 보완 계약(설계 중)과 묶지 않는다"
owns:
  - src/app/[lang]/mobile/approval/__tests__/mobileApprovalV2.ui.test.tsx
  - REPORT.md
owns_source: "클로드 확인(428dd534, 11-20). 단독 실행 결과 4건 모두 'expected vi.fn() to be called with arguments' 로 실패. src/hooks/approval/useMobileApproval.ts:33 userUid = appUser?.member_id(PGR137). 시험 src/app/[lang]/mobile/approval/__tests__/mobileApprovalV2.ui.test.tsx:40 의 가짜 사용자는 uid 'u-1' 만 있고, :54·:141 결재선 uid 도 'u-1' 이다. 회원 id 와 같은 값을 member_id 로 넣으면 결재선과 맞는다"
tests_checked:
  - "이 파일 하나만 바뀐다. 다른 시험은 PGR94-PUSH-15 하네스에서 ui 게이트의 이 파일 4건 말고 전부 통과했다(672 통과)"
verify: npx vitest run -c vitest.ui.config.mts "src/app/[lang]/mobile/approval/__tests__/mobileApprovalV2.ui.test.tsx" src/hooks/approval && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && npm run lint
attempt: 1
prior_failure:
  - none
open:
  - none
---

# PGR140-PUSHFIX — 모바일 결재 시험의 가짜 사용자에 회원 id

## 할 일

### §1 시험 목 한 줄

`src/app/[lang]/mobile/approval/__tests__/mobileApprovalV2.ui.test.tsx:40` 의 줄

`      uid: 'u-1', company_code: 'COMP-A', role: 'admin', name: '나',`

을 아래로 바꾼다(member_id 를 uid 바로 뒤에 넣는다):

`      uid: 'u-1', member_id: 'u-1', company_code: 'COMP-A', role: 'admin', name: '나',`

다른 줄은 바꾸지 않는다. 바꾼 뒤 verify 를 돌려 이 파일 4건이 통과하는지 본다.

### §2 커밋·보고서

git commit -m "PGR140-PUSHFIX: 모바일 결재 시험 가짜 사용자에 member_id"

- `git add` 는 시험 파일 하나만. `REPORT.md` 에 verify 출력 마지막 20줄. REPORT.md 는 커밋하지 않는다.

## 허용

- §1 의 한 줄 변경, §2 커밋 1개와 REPORT.md 작성.

## 금지

- src/hooks/approval/useMobileApproval.ts:33 을 uid 로 되돌리지 마라(서버 결재 판정이 회원 id 다).
- 시험 파일의 expect 줄·시험 이름·시간 제한을 바꾸거나 지우거나 skip 하지 마라. :54·:141 결재선 값도 바꾸지 마라.
- `--no-verify` 금지, 백그라운드 실행 금지.
