---
intent: "PGR145-ABCFIX: 18차 push 를 막은 coverage 게이트 실패 1건을 고친다. PGR144 가 ABC 등급을 BC 방식(자기 앞까지의 누적 80/95 미만)으로 바꿔 품목 1개는 A 가 맞는데(src/lib/analytics/abcEngine.test.ts 의 '단일 품목 → A'), 옛 규칙(자기 포함 누적 100% → C) 기대값이 src/server/analytics/abc.test.ts:27 에 남아 있다. 같은 계약에 recover-account 중복 로그인 표식(sessionId)을 약한 Math.random 대신 crypto.randomUUID 로 만드는 한 줄을 묶는다"
risk: low
base: 5366e376
bundle: "push 거부 보정 1줄 + recover-account 난수 1줄 — 둘 다 한 줄이라 한 계약으로 묶음, 진행 중인 다른 계약 없음"
owns:
  - src/server/analytics/abc.test.ts
  - src/app/api/auth/recover-account/route.ts
  - REPORT.md
owns_source: "클로드 확인(5366e376, 11-20). 18차 push 보고서 _prod_batches/PGR94-PUSH-18 의 유일한 실패는 abc.test.ts 'Number.MAX_SAFE_INTEGER 금액을 반올림 없이 문자열로 응답'(기대 C, 실제 A). 클로드 단독 실행: abc.test.ts 6/7·parity.test.ts 통과, tests/pg/w4_d_u3_bi.test.ts 4/4 통과. abc_class 를 단언하는 시험은 이 셋과 abcEngine.test.ts 뿐(grep). sessionId 는 Users 문서에 저장돼 src/contexts/auth/userValidationHelpers.ts:19-29 가 localStorage 값과 비교하는 중복 로그인 감지 표식이다. recover-account 시험(route.test.ts·route.verifiedOnly.test.ts·recoverAccount.d15.test.ts·src/lib/portal/internalReject.test.ts)은 Math.random 을 흉내 내지 않고 sessionId 형식을 단언하지 않는다(grep). 라우트의 crypto import 선례는 src/app/api/finance/journal/templates/route.ts:2 의 import crypto from 'crypto'"
tests_checked:
  - "abc.test.ts 의 다른 6건과 parity.test.ts 는 등급 규칙 변경 뒤에도 통과(클로드 실행). internalReject.test.ts:147 은 차단 때 sessionId 가 없다는 단언이라 값 형식과 무관"
verify: npx vitest run src/server/analytics/abc.test.ts src/app/api/auth/recover-account/route.test.ts && npx vitest run src/app/api/auth/recover-account/route.verifiedOnly.test.ts src/app/api/auth/recoverAccount.d15.test.ts && npx vitest run src/lib/portal/internalReject.test.ts src/lib/analytics/abcEngine.test.ts && npx tsc --noEmit -p tsconfig.json && node scripts/harness/line-guard.mjs && npm run lint
attempt: 1
prior_failure:
  - none
open:
  - none
---

# PGR145-ABCFIX — ABC 옛 기대값 1줄 + recover-account 난수 1줄

## 할 일

### §1 `src/server/analytics/abc.test.ts` — it('Number.MAX_SAFE_INTEGER 금액을 반올림 없이 문자열로 응답') 안

- :27 `      abc_class: 'C',` → `      abc_class: 'A', // PGR144 BC 방식: 앞 누적 0% 라 품목 1개는 A`
- 이 it 의 다른 줄(sales_amount·margin_rate·cumulative_sales_ratio)과 파일의 다른 it 는 바꾸지 않는다.

### §2 `src/app/api/auth/recover-account/route.ts`

- :8 `import { recordRecoverAudit } from "./recoverAudit";` 바로 뒤에 한 줄: `import crypto from "crypto";`
- :91 `    const sessionId = Math.random().toString(36).substring(2) + Date.now().toString(36);` → `    const sessionId = crypto.randomUUID();`
- :84 의 관리자 이메일 분기와 그 밖의 줄은 바꾸지 않는다.

### §3 커밋·보고서

git commit -m "PGR145-ABCFIX: ABC 단일 품목 기대값을 BC 방식 A 로, recover-account sessionId 를 randomUUID 로"

- `git add` 는 owns 의 코드·시험 파일 2개만. REPORT.md 에 verify 출력 마지막 30줄. REPORT.md 는 커밋하지 않는다.

## 허용

- §1~§3 의 변경, 커밋 1개, REPORT.md 작성.

## 금지

- src/lib/analytics/abcEngine.ts:1 과 src/lib/analytics/abcEngine.test.ts:1 을 바꾸지 마라(등급 규칙은 PGR144 에서 정한 것).
- abc.test.ts 의 it 이름·다른 단언을 바꾸거나 지우지 마라. skip·todo·시간 제한 변경 금지.
- recover-account route.ts:84 의 관리자 분기, :92-95 의 저장 필드, 응답 본문의 sessionId 필드를 바꾸거나 지우지 마라.
- `--no-verify` 금지, 백그라운드 실행 금지.
