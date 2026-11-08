---
intent: "W4 확장 흐름 B-U — 구독·결제 화면"
risk: high
bundle: "요금 선택부터 결제 결과·좌석 권리·토큰 잔액까지 같은 서버 견적과 작업 키를 유지해야 중복 결제와 미확정 권리 개통을 막을 수 있다."
owns:
  - "src/app/[lang]/billing/components/AiTokenPackageSelection.tsx"
  - "src/app/[lang]/billing/components/BillingSettingsContent.tsx"
  - "src/app/[lang]/billing/components/PackageBillingSummary.tsx"
  - "src/app/[lang]/billing/components/packageData.ts"
  - "src/app/[lang]/billing/components/useAiTokenPackages.ts"
  - "src/app/[lang]/billing/components/usePackageTokenPayment.ts"
  - "src/app/[lang]/billing/fail/components/BillingFailView.tsx"
  - "src/app/[lang]/billing/fail/page.tsx"
  - "src/app/[lang]/billing/page.tsx"
  - "src/app/[lang]/billing/success/components/BillingSuccessView.tsx"
  - "src/app/[lang]/billing/success/page.tsx"
  - "src/app/[lang]/settings/billing/components/BillingOverview.tsx"
  - "src/app/[lang]/settings/billing/components/BillingPageContent.tsx"
  - "src/app/[lang]/settings/billing/components/BillingSummaryCard.tsx"
  - "src/app/[lang]/settings/billing/components/CouponInput.tsx"
  - "src/app/[lang]/settings/billing/components/ExtraSeatsInput.tsx"
  - "src/app/[lang]/settings/billing/components/billingData.tsx"
  - "src/app/[lang]/settings/billing/components/payWithCreditsFlow.ts"
  - "src/app/[lang]/settings/billing/components/useAutoPayCheckout.ts"
  - "src/app/[lang]/settings/billing/components/useBillingPaymentActions.ts"
  - "src/app/[lang]/settings/billing/components/useBillingPricing.ts"
  - "src/app/[lang]/settings/billing/components/tabs/AiTokenPurchaseTab.tsx"
  - "src/app/[lang]/settings/billing/components/tabs/BillingHistoryTab.tsx"
  - "src/app/[lang]/settings/billing/components/tabs/SubscriptionModuleTab.tsx"
  - "src/app/[lang]/settings/billing/history/components/BillingHistoryContent.tsx"
  - "src/app/[lang]/settings/billing/history/page.tsx"
  - "src/app/[lang]/settings/billing/page.tsx"
  - "src/components/billing/AddonSubscriptionCard.tsx"
  - "src/components/billing/AutoPayConsentSection.tsx"
  - "src/components/billing/BillingAccessRestrictedView.tsx"
  - "src/components/billing/CheckoutConsentBox.tsx"
  - "src/components/billing/PaymentConfirmationDoc.tsx"
  - "src/components/billing/RefundRequestButton.tsx"
  - "src/app/[lang]/settings/billing/components/useAutoPayCheckout.test.ts"
  - "src/app/[lang]/settings/billing/components/useBillingPaymentActions.test.ts"
  - "src/components/billing/AddonSubscriptionCard.test.ts"
  - "src/components/billing/AutoPayConsentSection.test.tsx"
  - "src/components/billing/CheckoutConsentBox.test.tsx"
  - "src/app/[lang]/billing/components/paymentSession.ts"
  - "src/app/[lang]/billing/__tests__/w4_checkout.ui.test.tsx"
  - "src/app/[lang]/billing/__tests__/w4_result.ui.test.tsx"
  - "src/app/[lang]/settings/billing/__tests__/w4_subscription.ui.test.tsx"
  - "src/app/[lang]/settings/billing/__tests__/w4_refund.ui.test.tsx"
  - "tests/e2e/w4/b.spec.ts"
  - "REPORT_W4_B-U.md"
owns_source: "2026-11-09 A:/lanes/pgr2int HEAD dcc1b47393e1ae55e35410516efe63e6abfbbfc0. W4_BUNDLES.md 부록 B.2-B의 44개 정확한 경로 중 화면/컴포넌트 33개만 추출했다. 실행한 git -C A:/lanes/pgr2int ls-files -- ':(literal)src/app/[lang]/billing' ':(literal)src/app/[lang]/settings/billing' src/components/billing 결과 49개 추적 파일과 선행 PLAN_B-S.txt를 대조했다. 기존 UI 시험 5개는 이 추적 목록에 있고 paymentSession과 w4 시험·보고서는 새 제안이다. 옛 서버 helper·공유 가드는 제외한다."
verify: "npx.cmd tsc --noEmit -p . && npx.cmd vitest run --configLoader native -c vitest.ui.config.mts && npx.cmd vitest run --configLoader native src/components/billing src/app/[lang]/settings/billing && npx.cmd vitest run --configLoader native -c vitest.pg.config.mts && npx.cmd playwright test tests/e2e/w4/b.spec.ts --project=chromium --workers=1 && node scripts/check_i18n.js && node scripts/harness/kst-guard.mjs && node scripts/harness/client-secret-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/firebase-ratchet.mjs && node scripts/harness/line-guard.mjs && node scripts/harness/audit-guard.mjs && npm.cmd run harness"
attempt: 1
open:
  - "기반 B-S는 권리/견적/좌석까지만 제공한다. 결제 준비·승인/웹훅·자동결제·쿠폰/크레딧·환불·토큰 원장의 후속 B-S API/DTO 인계 전 해당 화면은 부분/차단이다."
  - "C/X의 인증 갱신·MFA·SubscriptionGuard·파일/송신·번역 합류가 필요하다. PG/provider 실환경과 실제 결제 안전한 시험 계정은 미확인이다."
  - "옛 서버 helper·배치·route 삭제는 B-R이다. 이 UI 계약만으로 기존 20개 route·30개 Firebase 전체 해소를 주장하지 않는다."
---

## 실행 범위와 고정 규칙
이 파일은 구현 계약 초안이다. 지금은 읽기·초안 작성만 하며 아래 시험/빌드/DB/네트워크/구현을 실행하지 않는다.
후속 구현 기준은 A:/lanes/pgr2int의 위 HEAD이며 별도 승인된 레인에서 정확한 owns만 수정한다.
포그라운드로만 실행한다. 하위 에이전트 금지. 커밋·push 금지. 배포·미리보기 배포 금지.
UTF-8 BOM 없이 작성한다. 파일당 200줄 이하. 단언 삭제·압축·완화 금지. 기준선 완화 금지.
설계 문서 읽지 마라. 필요한 사실과 인계 조건은 이 계약 본문에 직접 적었다.
A:/lanes/_K_RULES.md·저장소 AGENTS.md·.agents/rules/common-security.md §12를 읽고 따른다.
_K_RULES의 서버/API·src/lib/v2·src/hooks/v2 수정 금지를 그대로 따른다. 이 UI 계약으로 서버 권한을 확장하지 않는다.
owns 밖 추가·수정·삭제 금지. 추가 분리가 필요하면 계약부터 다시 고정한다. 기존 slotManifest.generated.ts와 다른 레인 변경을 보존한다.
시작·종료 git status --short와 git diff --name-only를 기록한다. 새 의존성·Firebase 새 쓰기·옛 API 폴백·가짜 UUID/기본 수량 금지.
표준 Postgres를 원장으로 쓴다. Supabase 전용 기능은 꼭 필요한 경우만 사용하고 REPORT에 전용 기능/이유를 적는다.
공유 파일은 C에 변경 제안/실패 입력/파일:줄을 제출하고 C가 직렬 통합한다. X 소유 정의 분리는 X 처리 후 C 등록이며 업무가 직접 수정하지 않는다.
C 전담은 registry/index/aggregator·공통 fields/zod·마이그레이션 번호/SQL·locale·인증/셸·시험 설정/게이트·src/server/outbound/storage다.
최대 동시 4슬롯에는 C/X 통합도 포함한다. 네 업무 실행 중 공유 변경은 한 업무를 대기시켜 합류하며 무거운 PG/빌드는 전체 동시 2개 이하다.
실제 자원 create/updateSchema·listColumns·readOnly를 읽고 허용 필드만 쓴다. 없는 필드/입력을 버리지 말고 기능 준비 중과 자원 보강 표로 남긴다.
권한/조회 실패는 fail-closed, 정상 AAL1은 보존한다. 민감 작업 AAL2·회사/지점/RLS·멱등 키·트랜잭션·감사·KST를 함께 검증한다.
비밀값은 서버 환경변수만, 클라이언트는 승인된 NEXT_PUBLIC 허용 목록만. 외부 호출은 src/server/outbound만 사용한다.
송신 허용 호스트·개인정보 최소화/가림·메타 감사를 적용한다. 로그/오류/REPORT에 개인정보·암호문·해시·토큰 값을 남기지 않는다.
응답은 허용 열만, 오류 보고는 sendDefaultPii=false와 본문/쿠키/Authorization 제거다. 공용 보강 필요는 C 합류 전 차단이다.
화면 수용 기준은 web-interface-guidelines·design-review다. label/aria-label·키보드·focus 복귀·오류 안내·축소 모션을 검증한다.


## 할 일 1번 — 실패하는 시험 먼저
1. w4_result.ui.test.tsx에서 success URL의 paymentId/금액/status만 조작했는데 성공·권리가 표시되는 실패를 실제 결과 화면 렌더로 먼저 재현한다.
2. checkout 시험은 가격/쿠폰/좌석 수 변조·중복 클릭·네트워크 단절·401 갱신/MFA 왕복 후 같은 작업 키와 작성 값이 남는지 단언한다.
3. subscription/refund 시험은 서버 확정 전 권리/토큰 증가 0, 조회 실패의 무료/무제한 폴백 0, 부분 환불 실패의 성공 토스트 0을 단언한다.
4. 남기는 모든 쓰기 버튼·모달마다 실제 클릭→정확한 v2 메서드/본문/Idempotency-Key/응답 반영 시험을 대응한다. 임의 listColumns 밖 키 노출 방지도 둔다.

## 할 일 2번 — 견적·결제·결과 화면
1. billing·billing/success·billing/fail·settings/billing·history의 다섯 page와 업무 컴포넌트를 연결한다. 기존 공유 가드의 공개 props/반환 모양은 유지한다.
2. planVersionId·좌석·기간으로 B-S 서버 견적을 받아 통화/금액/세금/유효기간을 표시한다. packageData/billingData의 임의 가격을 결제 금액으로 보내지 않는다.
3. 쿠폰/크레딧·자동결제 동의·추가 좌석·토큰 패키지·구독 모듈 선택은 서버가 허용한 실제 필드만 전송한다. 미지원 입력을 조용히 빼고 성공시키지 않는다.
4. 결제 준비 DTO·provider 세션·허용 리다이렉트는 B 후속 서버 계약으로 먼저 동결한다. 브라우저 비밀 키/카드/계좌 저장·외부 개별 fetch 금지.
5. provider SDK/리다이렉트 등 외부 접속 경계가 공용 송신 규칙과 합의되지 않았으면 결제를 보류한다. 클라이언트가 직접 승인/검증/환불하지 않는다.
6. success/fail URL은 탐색 힌트다. 서버의 회사/사용자 소유 결제 상태·금액·권리 원장을 재조회해 확정하고 임의 query 값으로 성공 처리하지 않는다.
7. 웹훅 지연·역순·타임아웃은 처리중/결과 미확인 상태로 보여 준다. 새 결제를 만들지 않고 같은 서버 결제 ID/멱등 키로 재조회·복구한다.
8. C/X /me·billing/rights를 재조회하여 구독/모듈/좌석/토큰이 같은 원장과 일치한 뒤 표시한다. 관리자 역할만으로 이용을 무조건 허용하지 않는다.
9. readOnly subscriptions/payments/refunds/plan-versions에 범용 R POST 금지다. 남길 쓰기는 후속 B action만 호출하며 API가 없으면 준비 중으로 차단한다.

## 할 일 3번 — 기록·환불·공유 인계
1. 청구/결제/환불 이력은 서버 허용 열만 표시한다. 결제 조회의 다른 회사/다른 결제 ID 바꾸기를 시험하고 원문 결제 토큰·청구 연락처를 내보내지 않는다.
2. 부분/전체 환불·자동결제 중지/갱신·토큰 환불은 서버 판정/잔액·보류금 원장을 소비한다. UI refundEligibility 계산만으로 승인하지 않는다.
3. 결제 문서/영수증은 인증 다운로드 경계를 사용한다. 카드·계좌·이메일·주소가 URL/CSV/로그/오류 보고에 새지 않게 한다.
4. UI 날짜와 요청 기간은 KST 헬퍼로 처리한다. t 정적 키는 w4.b 이름공간과 ko/en/ja/zh 번역을 REPORT에 제출하고 C만 locale에 반영한다.
5. src/lib/billing의 서버 트랜잭션 helper·src/services/billing/tokens의 옛 서버 구현을 클라이언트에서 import하지 않는다. 끊어진 호출과 R 인계 목록을 보고한다.
6. 실제 셸에서 플랜→견적→결제 준비→확정 재조회→이력→환불→권리 재조회를 클릭한다. 정상/취소/실패·재접속 증거 없이 화면 연결 통과 금지.
7. REPORT에 다섯 화면별 옮김/부분/보류·자원 정의 파일:줄·없는 필드·쓰기 시험·번역/공유 파일 요청·옛 호출 0 여부를 남긴다.

## 완료 판정 명령과 보고
첫 시험: npx.cmd vitest run --configLoader native -c vitest.ui.config.mts src/app/[lang]/billing/__tests__/w4_result.ui.test.tsx
실제 행동 단언의 RED→수정→GREEN을 기록한다. 구문/import 오류·SDK 메서드 존재 분기·약한 부정 단언·대기시간 증가를 RED/PASS로 대체하지 않는다.
verify는 cmd.exe /d /c에서 순서대로 포그라운드 실행한다. 등록/환경 미비·필수 시험 미수집·SKIP·미실행은 부분/차단이다.
npm.cmd audit --omit=dev --json을 시작/종료에 별도로 실행해 원문 exit code와 수량 비교 판정을 분리한다.
moderate 13·high 0·critical 0보다 증가 금지, 시작값이 낮으면 그 값을 유지한다. 조회/JSON 실패는 검증 실패이며 예외/기준선 추가 금지다.
rg -n으로 변경 함수/필드/경로·import/export·props/반환형 소비자를 src/apps/packages/scripts/tests 전수 확인한다. 없는 디렉터리는 미확인으로 기록한다.
partners-recruiting 등 외부 저장소의 경로/공유 DB 소비자는 미확인이다. 미발견을 소비자 0으로 보고하거나 옛 파일 삭제 근거로 쓰지 않는다.
같은 키/같은 본문 재요청·동시 요청 효과 1회, 같은 키/다른 본문 409·row_version 충돌·401/MFA·500/timeout·부분 실패 복구를 실제 HTTP+PG로 확인한다.
실제 셸 클릭의 v2 경로/메서드/본문/회사·지점·멱등 키·응답과 PG 행/원장/감사 재조회를 기록한다. route stub만으로 통과 금지다.
실제 인증 E2E의 trace/screenshot/video는 끈다. 인증 헤더 값·TOTP QR·개인정보·비밀값은 관측 산출물에서 제외한다.
REPORT에 변경 파일·호출부/DTO 표·실패 보존·공유 파일/번역/SQL 제출·명령/exit code·Test Files/Tests/skip·미확인을 그대로 적는다.
전체 Firebase 래칫 시작/종료와 이 owns의 전환 집합·다른 레인 기여를 분리한다. AD는 161개 별도 분모이며 고객 기본 래칫 기여 0이다.
쓰기마다 클릭/본문 시험과 옮김/부분/준비 중 표가 필요하다. 번역은 업무별 정적 t 키와 4개 언어 문구를 C에 제출한다.
기능을 숨긴 상태로 완료 건수를 올리지 않는다. 이번 S/U를 해당 묶음 R·Firebase 전체 제거·출시 완료로 확대하지 않는다.
서버 연결 이정표는 클로드 주관 security-audit run-1~3 순차 완료와 각 두 검증기 통과 전 최종 승인하지 않는다.
