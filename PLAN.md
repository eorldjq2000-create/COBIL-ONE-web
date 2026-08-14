# Group 4~6: 남은 보안 취약점 수정 (API_CONTROL_MATRIX 47개 고위험 라우트 검수)

Group 1~3(치명적 결함, 결제 금액 위조, 고아 라우트 제거)은 이미 완료·배포됨. 이번엔 남은 HIGH/MEDIUM 등급 6건을 처리한다.

## Group 4 — HIGH: PortOne 웹훅 서명 미검증

### `src/app/api/portone/webhook/route.ts`
- 문제: `PORTONE_WEBHOOK_SECRET`을 환경변수에서 읽기만 하고 실제 서명 검증에 전혀 쓰지 않음(코드 자체 주석에도 "선택적"이라 표기돼 있으나 사실상 미구현). 결제 단건 재조회로 위조를 어느정도 방어하고는 있지만, 서명 검증 없이는 아무나 이 엔드포인트를 두드려 포트원 API 호출을 강제로 트리거시킬 수 있음(비용/레이트리밋 낭비 공격 및 잠재적 로직 오남용 벡터).
- PortOne V2 웹훅은 Svix 호환 서명 스킴을 씀: 요청 헤더 `webhook-id`, `webhook-timestamp`, `webhook-signature`(형식 `v1,<base64>`), 시크릿은 `whsec_` 접두사가 붙은 base64 문자열.
- 수정 방향 (신규 npm 패키지 추가 없이 Node 내장 `crypto`만 사용):
  1. `request.text()`로 raw body를 먼저 읽고(JSON.parse는 그 이후에 수행 — 서명은 원문 바이트 기준이어야 함), `webhook-id`/`webhook-timestamp`/`webhook-signature` 헤더를 읽는다.
  2. `webhookSecret`이 없으면 500으로 즉시 차단(현재처럼 `portoneSecret` 없을 때와 동일하게).
  3. `whsec_` 접두사를 제거하고 base64 디코딩한 바이트를 HMAC-SHA256 키로 사용해 `${id}.${timestamp}.${rawBody}` 문자열에 서명, base64 인코딩한 결과를 `webhook-signature` 헤더에 포함된 서명들(공백으로 여러 개 올 수 있음, 각각 `v1,<sig>` 형식)과 `crypto.timingSafeEqual`로 상수시간 비교.
  4. 서명 불일치 또는 헤더 누락 시 401 반환.
  5. `webhook-timestamp`가 현재 시각과 5분 이상 차이나면 재전송 공격 방어를 위해 400 반환.
  6. 이후 로직(결제 단건 재조회, Firestore 트랜잭션 등)은 기존 그대로 유지.
- `.env.example` 또는 관련 문서에 `PORTONE_WEBHOOK_SECRET`이 `whsec_`로 시작하는 값이어야 함을 주석으로 남긴다(실제 값은 절대 커밋하지 않음).

## Group 5 — MEDIUM: 테넌트 격리 누락 (Cross-tenant 취약점)

### 5-1. `src/app/api/finance/tax/route.ts`
- 문제: 클라이언트가 body로 보낸 `cc`(company_code)를 그대로 믿고 해당 회사의 `TaxInvoices` 서브컬렉션에 문서를 씀. 인증된 사용자가 자기 회사가 아닌 다른 회사 코드를 `cc`에 넣어 보내면 타사 계정에 가짜 세금계산서를 주입할 수 있음(IDOR/테넌트 경계 붕괴).
- 수정: `verifyUser(request)` 결과의 `authResult.userData.company_code`를 진짜 회사 코드로 사용하고, 클라이언트가 보낸 `cc`는 무시한다(요청 바디의 `cc` 필드 자체를 안 쓰거나, 받더라도 `authResult.userData.company_code`와 일치하는지 검증 후 불일치 시 403). `authResult`에서 `userData`도 함께 구조분해해서 가져와야 함(현재 코드는 `uid`만 꺼내고 있음).

### 5-2. `src/app/api/finance/journal/receipt-proxy/route.ts`
- 문제: Firebase 토큰만 검증하고 `key` 파라미터가 요청자의 회사 소속인지 전혀 확인하지 않음(코드 자체 주석에도 "token doesn't always have it"이라며 이 갭을 인지하고 있었음). R2 오브젝트 키 컨벤션은 `{company_code}/receipts/{yyyy}/{mm}/{journalId}.jpg` (참고: `src/app/api/finance/journal/ocr-submit/route.ts:92`, `src/app/api/finance/fallback/route.ts:81`도 동일하게 `{company_code}/...`로 시작) — 즉 `key`의 회사 코드 접두사만 확인하면 타사 영수증 열람을 막을 수 있음.
- 수정: `verifyFirebaseIdToken`으로 얻은 `uid`로 Firestore `Users/{uid}` 문서를 조회해 `company_code`를 가져온 뒤, `key.startsWith(`${company_code}/`)`가 아니면 403을 반환한다(Admin SDK `getAdminDb()` 사용, 이 파일은 현재 admin db import가 없으므로 `@/lib/firebase-admin`에서 추가 import 필요).

## Group 6 — MEDIUM: 재무 쓰기 권한 검증 누락

### 6-1. `src/app/api/finance/aging/journal/route.ts`
- 문제: 인증(`verifyUser`)만 하고 `checkWritePermission(..., 'canWriteFinance', ...)` 권한 검증 없이 바로 `status: "APPROVED"`(승인 완료 상태) 회계 전표를 생성함. 재무 쓰기 권한이 없는 일반 직원도 이미 승인된 상태의 대손충당금 결산 분개를 만들 수 있음.
- 수정: `src/app/api/finance/journal/status/route.ts`의 기존 패턴을 그대로 따른다 — `checkWritePermission` import 추가, `isMasterOrAdmin || await checkWritePermission(uid, company_code, 'canWriteFinance', getAdminDb())` 체크를 인증 직후·Firestore 쓰기 이전에 추가, 권한 없으면 403 반환.

### 6-2. `src/app/api/finance/budget/route.ts` (POST, `type === 'EXPENSE'` 분기)
- 문제: 같은 파일의 `type === 'ALLOCATION'` 분기(line 86-90)는 `hasPermission(serverUser, 'canWriteFinance', defaultWriteRank)` 체크가 있는데, 바로 아래 `type === 'EXPENSE'` 분기(line 104-117)에는 동일한 체크가 빠져있음. 권한 없는 사용자도 예산 지출 트랜잭션(`BudgetTransactions`)을 임의로 추가할 수 있음.
- 수정: `EXPENSE` 분기 진입 시점에도 `ALLOCATION` 분기와 동일하게 `hasPermission(serverUser, 'canWriteFinance', defaultWriteRank)` 체크를 추가하고, 권한 없으면 403 반환. (이미 위에서 `serverUser`/`defaultWriteRank`를 계산해두고 있으므로 재사용만 하면 됨.)

## 검증 (전체 그룹 공통)
- 수정 파일마다 `checkWritePermission`/`hasPermission`/서명 검증 로직이 실제로 함수 반환 이전(Firestore 쓰기 이전)에 실행되는지 diff로 직접 확인
- `rm -rf .next tsconfig.tsbuildinfo` 후 `npx tsc --noEmit` — incremental 캐시 오탐 방지를 위해 반드시 캐시 삭제 후 실행
- `npm run build` 정상 완료
- `npm run lint` 0 warnings 유지
- Group 4는 신규 로직(HMAC 서명 검증)이므로, 가능하면 간단한 유닛 테스트(예: 올바른 서명은 통과, 틀린 서명/타임스탬프 만료는 401/400 반환)를 `route.test.ts`로 추가 — 기존 `finance/journal/batch/route.test.ts`, `scm/purchase-orders/approve/route.test.ts` 패턴 참고
- 커밋은 그룹별로 3개 분리: Group 4 커밋 1개, Group 5 커밋 1개(5-1, 5-2 함께), Group 6 커밋 1개(6-1, 6-2 함께) — 각 커밋 메시지에 어떤 취약점을 어떻게 막았는지 명시
- **각 커밋 직후 `git push origin main`까지 agy가 직접 실행할 것** (Claude는 push를 직접 실행하지 않음 — 이 프로젝트의 표준 규칙)
