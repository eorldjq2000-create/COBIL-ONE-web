---
intent: "W4 기반 B-S — 무료·기존 구독 권리와 좌석 범위 및 서버 금액 견적을 표준 Postgres에서 확정하여 C/X/AD에 읽기 인터페이스를 인계한다."
risk: high
bundle: "구독·권리·좌석·금액은 같은 유효기간과 회사 범위로 판단해야 무료 이용과 유료 이용의 권한 우회 및 동시 좌석 초과를 막을 수 있다."
owns:
  - "src/server/resources/domains/subscription_ai_portal_billing.ts"
  - "src/server/resources/domains/subscription_ai_portal_pay.ts"
  - "src/server/billing/types.ts"
  - "src/server/billing/schemas.ts"
  - "src/server/billing/rights.ts"
  - "src/server/billing/profile.ts"
  - "src/server/billing/quote.ts"
  - "src/server/billing/seats.ts"
  - "src/server/billing/bootstrap.ts"
  - "src/app/api/v2/billing/rights/route.ts"
  - "src/app/api/v2/billing/quote/route.ts"
  - "src/app/api/v2/billing/seats/assign/route.ts"
  - "src/app/api/v2/billing/seats/release/route.ts"
  - "tests/pg/w4_b_rights.test.ts"
  - "tests/pg/w4_b_quote.test.ts"
  - "tests/pg/w4_b_seats.test.ts"
  - "tests/pg/w4_b_http.test.ts"
  - "REPORT_W4_B-S.md"
owns_source: "2026-11-09 A:/lanes/pgr2int HEAD dcc1b47393e1ae55e35410516efe63e6abfbbfc0. 실행한 git -C A:/lanes/pgr2int ls-files src/server/billing src/server/resources/domains/subscription_ai_portal* 와 Get-Content 로 billing.ts와 pay.ts의 전 자원 readOnly 및 실제 listColumns를 확인했다. rg -n subscription·payment·entitlement·seat_assignment·plan_version 검색 db/migrations/0001_init.sql 과 Get-Content src/server/auth/profileSubscription.ts 로 기존 테이블과 프로필 조회를 확인했다. src/server/billing 및 API2/billing 경로와 w4 시험은 기존 추적 목록에 없고 새 제안 경로다."
verify: "npx.cmd tsc --noEmit -p . && npx.cmd vitest run --configLoader native -c vitest.pg.config.mts && npx.cmd vitest run --configLoader native src/server && npx.cmd vitest run --configLoader native -c vitest.ui.config.mts && node scripts/check_i18n.js && node scripts/harness/kst-guard.mjs && node scripts/harness/client-secret-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/firebase-ratchet.mjs && node scripts/harness/line-guard.mjs && node scripts/harness/audit-guard.mjs && npm.cmd run harness"
attempt: 1
open:
  - "실제 무료 플랜·가격표·세율·좌석 수는 DB 행으로 확인해야 한다. 없는 가격·한도를 코드 기본값으로 만들지 않는다."
  - "결제 준비·외부 승인·웹훅·갱신·환불·토큰 지급과 B-U/R은 후속 계약으로 남긴다. 이번 기반 계약을 B 전체 완료로 보고하지 않는다."
  - "C-U의 프로필 연결·필요한 새 마이그레이션 직렬 적용 뒤 통합 HTTP 검증이 필요하다."
---

## 실행 범위와 규칙
후속 구현 기준 저장소는 A:/lanes/pgr2int의 위 HEAD다. 정확한 owns 파일만 수정한다.
포그라운드로만. 하위 에이전트 금지. 커밋·push 금지. 배포·미리보기 배포 금지. UTF-8 BOM 없이.
단언 삭제·완화·압축 금지. 기준선 완화 금지. 새 파일 200줄 이하. 새 의존성·호환 Firebase 쓰기 금지.
설계 문서 읽지 마라. 필요한 사실은 이 계약 본문에 직접 적었다.
A:/lanes/_K_RULES.md·저장소 AGENTS.md·.agents/rules/common-security.md §12를 따른다.
_K_RULES의 화면 전환용 서버 수정 금지 대신 이 B-S 계약의 정확한 서버 owns만 허용한다. 그 밖의 공용 파일은 읽기 전용이다.
기존 비커밋 slotManifest.generated.ts 및 다른 레인 변경을 보존한다. 시작·종료 git status --short를 보고한다.
필수 스킬 원문: C:/Users/cs376/.agents/skills/supabase-postgres-best-practices/SKILL.md, C:/Users/cs376/.agents/skills/security-best-practices/SKILL.md, C:/Users/cs376/.agents/skills/supabase/SKILL.md.
Workers 변경은 이 계약에 없다. 필요시 C로 인계하며 C:/Users/cs376/.agents/skills/workers-best-practices/SKILL.md·cloudflare/SKILL.md 원문을 따른다.

## 현재 사실과 기반 범위
- 기존 billing/pay 자원은 모두 readOnly다. subscriptions/payments/refunds/entitlements/seat-assignments에 범용 CRUD 쓰기를 열지 않는다.
- plan_version은 company_id,plan_code,version_no,price_krw,features,valid_from,valid_to를 가진다. 가격·플랜을 회사 밖에서 가져오지 않는다.
- subscription은 plan_version과 기간/상태, entitlement는 feature_code/limit_value/valid_from/valid_to를 가진다.
- seat_assignment는 subscription_id/member_id/assigned_at/released_at을 가진다. 범위 검증과 할당 경쟁은 서버에서 해결한다.
- 기존 C 프로필 조회는 src/server/auth/profileSubscription.ts다. 이 파일은 C-U만 수정하고 B의 profile.ts를 같은 트랜잭션에서 호출한다.
- C 프로필 subscription 반환형은 id,status,planCode,startsOn,endsOn,paymentStatus,maxStaff,maxLists,modules다.
- modules는 기능 키별 status와 expiresAt이다. seatAssigned·aiTokenBalance 등 기존 /me 필드는 C가 유지하며 B와 같은 원장 기준으로 대조한다.
- 회사 코드는 사람이 보는 식별자다. 모든 SQL 회사 조건과 HTTP x-company-id는 검증된 UUID를 사용한다.
- 이번 기반은 읽기 권리·금액 견적·좌석 할당/해제 경계다. 결제 확정과 권리 개통은 이 견적 응답만으로 수행하지 않는다.

## 할 일 1번 — 실패하는 시험 먼저
1. w4_b_rights.test.ts: 무료/기존 정상 권리 성공, 구독 없음/만료/중지/좌석 없음/다른 회사 거부를 실제 PG 행으로 만든다.
2. w4_b_quote.test.ts: 입력 price_krw·amount·discount·status 변조를 거부하고 DB 가격으로만 동일한 견적이 나오는지 먼저 실패시킨다.
3. w4_b_seats.test.ts: 잔여 1좌석에 서로 다른 멤버가 동시 요청하면 성공은 1명뿐이고 다른 요청은 명시적 한도 충돌이다.
4. 같은 키·같은 본문 동시 전송은 효과 1회, 같은 키·다른 본문은 409, 트랜잭션 중간 실패는 할당·감사·신호 전부 롤백이다.
5. HTTP 시험은 실제 route와 RLS를 통과한다. 가짜 SDK 메서드 존재 분기·부정 단언만으로 PASS·시간 제한 늘리기 금지.

## 할 일 2번 — 공유 권리와 금액 계약 고정
1. rights.ts는 전달받은 PoolClient와 검증된 회사/멤버 범위로 읽는다. 별도 풀/서비스 역할 우회로 다른 스냅샷을 만들지 않는다.
2. profile.ts는 위 기존 subscription 모양과 null을 보존한다. 출처가 있는 값은 채우고 필드명을 새로 꾸며내지 않는다.
3. GET /api/v2/billing/rights는 자기 회사/멤버의 권리만 반환한다. 회사 관리자도 구독 유효기간과 기능 권리 검사를 거친다.
4. 권리 DTO는 companyId,memberId,subscription,seatAssigned,modules,maxStaff,maxLists,aiTokenBalance의 명시 허용 열로 고정한다.
5. 일반 직원의 정상 AAL1 권리 조회는 허용한다. 민감 청구 계정/좌석 변경은 서버 권한과 AAL2를 모두 요구한다.
6. 구독/권리 부재와 DB 조회 실패를 구분한다. 부재는 권리 없음, DB 실패는 일반화한 500이다. 무료·무제한 폴백 금지.
7. 기간은 KST 기준으로 고정한다. 날짜형 ends_on은 KST 해당 일 마지막까지, 시각형 valid_to는 경계 시각부터 만료다.
8. 빈 값/null/공백 UUID·상태 대소문자·%2C·중복 헤더·다른 회사 플랜/멤버·역전 기간·취소 행을 시험한다.
9. POST /api/v2/billing/quote 입력은 planVersionId,seats,startsOn,endsOn의 strict Zod다. seats는 1 이상의 안전한 정수다.
10. 가격은 지정 회사의 해당 기간 유효 plan_version과 검증된 기능 한도에서 읽는다. 없는 정책은 QUOTE_UNAVAILABLE로 거부한다.
11. 원 단위 정수 금액은 bigint/검증된 10진 문자열로 다룬다. 부동소수점 반올림·임의 세율·클라이언트 금액 신뢰 금지.
12. quote 출력은 companyId,planVersionId,seats,startsOn,endsOn,currency,amountKrw,taxAmountKrw,totalKrw다. 금액은 10진 문자열, currency는 KRW다.
13. 견적은 결제 성공·권리 부여 증거가 아니다. 공급가·세금 산식과 원본 DB 열을 REPORT에 적고 정책 부재면 성공 응답을 만들지 않는다.

## 할 일 3번 — 좌석·무료 초기화·인계
1. assign/release는 defineRoute 인증→권한→app.begin_request→같은 트랜잭션으로 처리한다. Idempotency-Key 필수다.
2. assign 입력 subscriptionId,memberId / release 입력 seatAssignmentId를 strict Zod로 검증한다. 모든 FK는 동일 회사에서 확인한다.
3. 구독 행을 잠근 뒤 현재 활성 좌석과 한도를 다시 계산한다. 다른 키의 중복 할당도 막고 해제 재시도는 원래 결과로 수렴시킨다.
4. row_version을 사용하는 행은 기존 동시 수정 규칙을 지킨다. 오류는 400/401/403/409/500으로 일반화하며 DB 내부문을 내보내지 않는다.
5. bootstrap.ts는 C의 회사 생성 트랜잭션에 참여한다. DB에 확정된 무료 플랜/권리만 초기화하고 가짜 가격·임의 한도를 생성하지 않는다.
6. DB 정책·잠금·유일성 보강이 필요하면 SQL 내용을 REPORT에 제출한다. 새 번호는 C-U의 0034 한 파일에 직렬 통합한다.
7. 기존 마이그레이션·공통 *_zod·aggregator·registry·locale 수정 금지. B가 정의를 제출하면 C만 등록/마이그레이션 적용한다.
8. 결제 키·카드·청구 이메일·provider 응답을 권리 DTO/로그/감사에 넣지 않는다. hiddenColumns와 실제 허용 응답 열을 함께 대조한다.
9. 새 외부 결제 호출은 이 단계에서 만들지 않는다. 후속 결제는 공용 safeFetch+outbox, 서명·금액 대조와 원자적 권리 반영이 선행 조건이다.
10. C/X/AD에 함수 인자·반환형·HTTP 메서드/오류·resource_type·권한·기간 경계를 REPORT로 동결 인계한다.
11. rg -n으로 src/apps/packages/scripts/tests 호출부를 전수 확인한다. 외부 partners-recruiting 경로는 미확인이며 삭제 안전성으로 확대 해석하지 않는다.

## 완료 판정 명령
첫 명령: npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_b_rights.test.ts
그 다음 w4_b_quote/w4_b_seats/w4_b_http를 각각 실패→수정→성공으로 기록하고 최종 verify를 cmd.exe /d /c에서 실행한다.
무거운 PG/빌드 검증은 전체 레인 합계 동시 2개 이하, 모든 시험은 포그라운드다.
npm.cmd audit --omit=dev --json의 시작/종료 취약점 수를 비교한다. moderate 13·high 0·critical 0보다 증가 금지, 시작값이 낮으면 더 낮은 값을 유지한다.
원문 audit exit code와 수량 판정을 구분하고 네트워크/JSON 실패는 미검증이다. audit 기준선·예외 추가 금지.
REPORT에 실제 PG/HTTP 입력·2xx 응답/거부·행 개수/트랜잭션/감사·명령 exit code·Test Files/Tests·skip을 적는다.
전체 Firebase 래칫과 본 계약 기여를 따로 적는다. 신규 서버 기반 계약이므로 UI 30개 해소나 B-U 완료를 주장하지 않는다.
C가 반영한 /api/v2/me와 /billing/rights의 같은 계정·회사 결과가 일치해야 통합 통과다.
무료/정상 AAL1 성공과 관리자 AAL2 거부/성공 둘 다 실제 HTTP로 확인한다. DB 실패 때 쓰기 0도 확인한다.
스키마·가격 정책·환경 미확인 또는 필수 시험 미실행이면 부분/차단이다. 서버 연결 종료 뒤 클로드 주관 security-audit 3회 순차·각 두 검증기 통과 전 최종 감사 완료 선언 금지.

