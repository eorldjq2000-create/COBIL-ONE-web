# PRD — AI 토큰 유료/보너스 분리 (토큰 묶음·유효기간·환불)

> 작성 2026-09-26 · 대상 앱 MY-DB(고객 ERP) + COBIL-admin(관리자) — Firestore `my-db-e82f3` 공유 · 상태: 설계 확정(구현 전)
> 짝 문서: SPEC.md(구현 명세) · FLOW.md(흐름) · WIREFRAME.md(화면) · REVIEW.md(확정 결정·위험)
> 사장님 결정 원본: `코빌원/_next/DECISIONS_20260925.md` "AI 토큰 약관(2026-09-26 A 확정)" 줄.
> 코드 근거 기준: MY-DB `8319897d`, COBIL-admin `2c94a55` (읽기 전용 조사, 2026-09-26).

## 1. 한 줄 요약
회사 토큰 잔액을 **묶음(lot)** 으로 쪼갠다. 결제로 산 토큰은 **유료 묶음**(5년, 환불 가능), 가입·관리자 지급·이관분은 **보너스 묶음**(1년, 환불 불가). 쓸 때는 **보너스(만료 빠른 순) → 유료(만료 빠른 순)** 으로 빠지고, 어느 묶음에서 몇 개 빠졌는지 원장에 남겨 OCR 실패 환불 때 **원래 묶음으로** 돌려준다. `Companies/{cc}.ai_token_balance`는 지금 읽는 곳이 많아 **합계 사본으로 유지**하고, 묶음을 바꾸는 모든 쓰기가 같은 트랜잭션에서 합계도 다시 쓴다.

## 2. 왜 하는가 (현황, 2026-09-26 코드 근거)
- 잔액은 숫자 하나다. 출처·만료가 없어 사장님 약관 결정(유료 5년·7일 환불·보너스 1년)을 **적용할 방법이 없다**. `Companies/{cc}.ai_token_balance`, 읽을 때 기본값 `?? 10000`(MY-DB `src/app/api/ai/usage/route.ts:25` 주석 "사장님 결정 기본값 10000", COBIL-admin `src/lib/aiTokenDefaults.ts:1`).
- **차감 경로가 11곳이고 방식이 제각각**이다(SPEC §0 표). 원장이 있는 곳, `AiUsageLogs`만 남기는 곳, 아무것도 안 남기는 곳, 절댓값으로 덮어쓰는 곳이 섞여 있다.
- **실제 결함 3건**:
  1. 필드가 없는 회사(MY-DB 가입 경로 `register-master`·`create-personal`은 필드를 안 쓴다)에서 OCR 등이 `?? 10000`으로 검사한 뒤 `FieldValue.increment(-10)`을 쓰면 **잔액이 -10이 된다**(`journalOcrCoinService.ts:22,32`, `cardLockService.ts:41,51`, `ocrTransactions.ts:23,34`, `summarize/route.ts:30,96`).
  2. 감사 로그 구독은 **다른 필드 `ai_coins`** 를 본다 → 항상 0이라 구독이 안 된다(`src/app/api/settings/audit-logs/subscribe/route.ts:37,61`).
  3. 구매 기록은 `Companies/{cc}/CoinTransactions`(하위 컬렉션)에 쓰는데(`paymentProcessor.ts:26`) 사용 내역 화면은 **최상위** `CoinTransactions`를 `companyCode`+`createdAt`으로 읽는다(`AiCoinHistorySection.tsx:24-30`). 게다가 최상위 `CoinTransactions`는 **규칙 매치가 없어 클라 읽기가 거부**되고(`firestore.rules`에 항목 없음), 복합 인덱스도 없다(`firestore.indexes.json`에 없음). → **사용 내역 화면은 지금 아무것도 못 보여 준다.**
- 관리자 토큰 지급(`GRANT_TOKENS`)은 잔액을 **절댓값으로 덮어쓰고**, 원장·멱등키가 없다(COBIL-admin `src/app/api/admin/companies/[code]/route.ts:114-141`).
- 관리자 환불 라우트(`/api/admin/refund`)는 `payments` 컬렉션에서 결제를 찾는데, **토큰 구매는 고객 앱 웹훅이 `payments`를 쓰지 않는다**(`paymentProcessor.ts:5-35`) → 토큰 결제는 지금 관리자 화면에서 환불할 수 없다(404).
- `/refund`·`/terms` 화면에 토큰 조항이 없다(`src/components/legal/RefundContent.tsx`, `TermsContent.tsx`).

## 3. 사용자와 시나리오
| 사용자 | 하는 일 |
|---|---|
| 고객사 대표(`role === 'master'`) | 토큰을 산다. 설정 › AI 탭에서 묶음별 잔액·만료일을 본다. **유료 묶음 환불을 요청**하고, 처리 전이면 취소한다 |
| 고객사 직원 | OCR·AI 요약 등으로 토큰을 쓴다(지금과 같음). 권한 7 이상은 사용 내역을 본다 |
| 관리자(COBIL-admin) | 보너스 토큰을 지급한다(사유·멱등키). 기업계약 회사를 `INVOICED`로 표시하고 계약 토큰을 넣는다. 환불 요청을 승인(PG 부분취소)·반려한다. 대시보드에서 **유료 발행잔액**을 본다(20억 원 도달 시 빨간 경고) |
| 시스템(일 1회 크론) | 만료된 묶음을 소멸시키고, 만료 30일 전 묶음에 알림을 1회 보내고, 발행잔액 스냅샷을 쓴다 |

## 4. 목표 (사장님 확정안 → 설계)
1. **묶음 = `Companies/{cc}/TokenLots/{lotId}`**, 종류 `PAID`/`BONUS`, 출처 `PURCHASE`/`ADMIN_GRANT`/`SIGNUP`/`MIGRATION`/`CONTRACT`/`RESTORE`.
2. **유효기간**: 유료 = 구매 시각의 KST 날짜 + 60개월 그날 23:59:59.999 KST, 보너스 = 지급일 + 12개월. 기업계약(`INVOICED`) 회사는 자동 만료·자동 환불 없음(계약서 우선).
3. **차감 순서**: 보너스 먼저(만료 빠른 순) → 유료(만료 빠른 순). 근거·경쟁 비교 REVIEW §1-1.
4. **환불**(유료만): 구매 후 7일(KST 날짜 기준) 안이고 한 토큰도 안 썼으면 **결제액 전액**, 그 밖엔 **남은 토큰 × 실제 결제 단가 × 90%, 원 미만 버림**. 대표가 요청 → 관리자가 승인하면 PortOne 부분취소. 요청하면 그 묶음은 **동결**(차감 안 됨)된다.
5. **만료 30일 전 알림** 묶음당 1회(앱 알림함). 이메일·문자 인프라는 없다(REVIEW R4).
6. **공용 차감·반환 함수 하나**를 모든 소비처가 쓴다. 기존 멱등(OCR `IdempotencyKeys`, 구매 `processedPayments`)과 OCR 실패 환불·크론 청소 환불을 그대로 유지하되, 반환은 **원래 묶음으로**.
7. **이관**: 기존 잔액은 출처가 없다. 실제 PortOne 구매가 있으면 그만큼 유료 묶음, 나머지는 보너스 `MIGRATION` 묶음(이관일 + 1년). **기본 dry-run 운영 스크립트**, 적용은 사장님 승인 후.
8. **원장 한 곳**: `Companies/{cc}/CoinTransactions`(하위 컬렉션)로 통일, 회사원(권한 7 이상) 읽기 규칙 추가 — 두 저장소 `firestore.rules` 바이트 동일 유지.
9. **발행잔액 모니터**: 전 회사 유료 묶음(활성·환불대기)의 `남은 토큰 × 결제 단가` 합. 관리자 대시보드 카드, 20억 원 이상이면 경고(선불전자지급수단 법률 검토 착수 신호).
10. **약관**: `/terms`·`/refund`에 토큰 조항 추가. **법무 검토 전 — 공개 전 변호사 검토 필수**(REVIEW §5 초안).

## 5. 범위
**포함**
- MY-DB: 묶음 모델·공용 함수, 소비처 11곳 전환, 구매 웹훅·가입 경로 묶음 생성, 사용 내역 화면 위치 수정, 묶음 조회·환불 요청 API와 설정 화면 섹션, 구매 화면 고지 문구, 약관 2화면, 만료·알림·발행잔액 크론.
- COBIL-admin: 보너스·계약 지급(멱등·원장), 계약 모드 표시, 신규 회사 가입 보너스 묶음, 관리자 웹훅의 토큰 결제 오인 처리 차단, 토큰 환불 승인·반려 화면·API(PortOne 부분취소), 대시보드 발행잔액 카드.
- 운영: 이관 스크립트 `_tools/ops/token-lots-migrate.mjs`.
- 규칙: 두 저장소 `firestore.rules`에 하위 `CoinTransactions` 읽기 1블록.

**범위 밖**
- 양도·현금화 기능(원래 없음 — 약관으로 금지만 명시).
- 이메일·문자 만료 통지(인프라 없음, REVIEW R4).
- 세금계산서(수정 세금계산서) 자동 발행 — 부분취소는 카드 취소만 한다(REVIEW R9).
- 읽는 쪽 기본값 `?? 10000` 정리(이관 뒤엔 모든 회사에 필드가 있어 무해). 별건.
- 죽은 코드 `src/services/ocrCoinRefund.ts`(호출 0건, 다른 필드 `aiOcrCoins`) 정리 — 별건.
- 관리자 매출 통계에 토큰 결제 포함 — 별건(REVIEW R10).
- 채용 AI 차감(`hr/recruiting` `DEDUCT_AI_COIN`)을 클라가 안 부르면 무료로 쓰이는 구조 — 별건(REVIEW R11).

## 6. 성공 기준(측정 가능)
| # | 기준 | 확인 방법 |
|---|---|---|
| S1 | 이관된 회사: 보너스 30 + 유료 100(구매) 상태에서 OCR 10 → 보너스 20·유료 100, 50 차감 → 보너스 0·유료 80, 원장 `allocations`가 묶음별 수량과 일치, `ai_token_balance` = 활성 묶음 합 | `tokenLedger.test` |
| S2 | OCR 실패 환불·크론 청소 환불이 **차감됐던 묶음으로** 정확히 돌려준다. 원래 묶음이 만료·환불됐으면 새 보너스 `RESTORE` 묶음(1년) | `tokenLedger.restore.test`, `ocrTokenLock.test` |
| S3 | 이관 안 된 회사(`token_lots_migrated_at` 없음)는 지금과 같은 결과(잔액만 차감) + 원장이 하위 컬렉션에. 필드 없는 회사가 10 쓰면 **9990**(지금은 -10) | `tokenLedger.test` legacy 묶음 |
| S4 | 구매 웹훅 2번 도착 → 유료 묶음 1개(`PAY_{paymentId}`), 원장 1건 | `paymentProcessor.test` |
| S5 | 환불 견적: 2026-09-01 10:00 KST 구매 11,000원/10,000토큰·미사용 → 09-08 23:59 KST 요청 = 11,000원(`FULL_7D`), 09-09 00:00 = 9,900원. 3,333토큰 남음 → `floor(3333×11000×9/(10000×10))` = 3,299원 | `tokenPolicy.test` |
| S6 | 환불 요청 → 묶음 `REFUND_PENDING`, 잔액에서 빠짐, 이후 차감이 그 묶음을 안 건드림. 관리자 승인 → PortOne `/cancel`에 `amount`=견적·`currentCancellableAmount` 전송, 묶음 `REFUNDED`. 같은 승인 재시도 → PG 호출 0회 추가 | `tokenRefund.test`(COBIL-admin) |
| S7 | 만료 크론: 만료 지난 활성 묶음 → `EXPIRED`·원장 `EXPIRE`·잔액 감소. 30일 안 묶음 → 알림 1건·`notice_sent_at`. 다음 날 재실행 → 알림 0건. `INVOICED` 회사는 둘 다 0건 | `tokenExpiry.test` |
| S8 | 관리자 지급 같은 멱등키 2번 → 묶음 1개·원장 1건, 두 번째 응답 `duplicate:true` | `tokenActions.test`(COBIL-admin) |
| S9 | 대시보드: 스냅샷 `paid_outstanding_won ≥ 2,000,000,000` → 빨간 경고 문구 | 카드 테스트 + 스크린샷 |
| S10 | 사용 내역 화면이 실제로 목록을 보여 준다(권한 7 이상), 권한 6 이하는 규칙 거부 → 화면은 "권한 없음" | 브라우저 주행 스크린샷 |
| S11 | 이관 dry-run 표가 회사별 원 잔액·유효 잔액·구매 내역·만들 묶음을 보여 주고, apply 뒤 재조회에서 **모든 회사 Σ활성 묶음 = `ai_token_balance`** | 스크립트 출력 |
| S12 | `npm run harness` exit 0 (배치마다, 해당 저장소) | 하네스 |

## 7. 제약
- 쓰기는 전부 서버(firebase-admin). `Companies/**`는 클라 쓰기 전면 거부(`firestore.rules:5-8`).
- 규칙·인덱스는 두 저장소가 공유하고 parity 게이트가 **옆 저장소 파일과 주석 뺀 줄 단위 비교**를 한다(`scripts/harness/rules-parity.mjs:58` → `../COBIL-admin/firestore.rules`). 규칙을 바꾸는 배치는 **두 파일을 같이** 고친다. 인덱스 파일은 안 바꾼다 — 새 조회는 단일 필드 조건이거나 조건 없는 컬렉션그룹 전체 읽기만.
- 규칙 배포는 사장님 계정 작업(자동 배포 안 함 — AGENTS 승인 원칙).
- 날짜는 KST. 만료 계산 `kstEndOfDayAfter(from, {months})`(MY-DB `src/lib/kst.ts:12`, COBIL-admin `src/lib/kst.ts:7`).
- 금액은 원 정수, 토큰은 정수. 환불 곱셈은 BigInt(토큰 × 원 × 9가 2^53에 닿을 수 있다).
- 새 파일·수정 파일 200줄 이하(테스트 포함, line-guard 래칫 MY-DB 28·COBIL-admin 26). 경계 파일: MY-DB `hr/recruiting/route.ts` 191, `ocr-submit/route.ts` 186, `ai/advanced/route.test.ts` 189, COBIL-admin `portone/webhook/route.ts` **198**, `useCompanies.ts` 294(이미 초과, 늘리지 않음).
- 두 앱은 코드를 import하지 않는다(코웨이·코빌원 공통 원칙: 필요한 코드는 복사). 묶음 스키마는 SPEC §1이 **계약**이고, 관리자 쪽은 지급·환불·집계에 필요한 부분만 복사한다.

## 8. 경쟁 제품 참고 (2026-09-26 웹 확인 — 확인 못 한 칸은 "확인 필요")
| 제품 | 무료/유료 분리 | 차감 순서 | 유효기간·환불 | 출처 |
|---|---|---|---|---|
| OpenAI API 선불 크레딧 | 무료 크레딧·구매 크레딧·그랜트 구분 | 현행 도움말: 무료 크레딧을 구매 크레딧보다 먼저. 옛 도움말: 만료가 빠른 것부터(현행 문서에서 재확인 못 함) | 구매 크레딧 1년 만료, 법·계약상 필요할 때 외 환불 불가 | help.openai.com 8264644 · openai.com/policies/service-credit-terms |
| Google Play | 프로모션 잔액과 선불 잔액(기프트카드) 별도 | 프로모션 잔액을 선불 잔액보다 먼저 | 프로모션은 제안에 적힌 날 만료, 미국 기프트카드는 만료 없음 | play.google/intl/ALL_ms/offer-terms · play.google/card-terms (미국 약관, 오래된 페이지) |
| 카카오페이 페이포인트 | 이벤트·적립별 유효기간 다름 | 유효기간 짧은 것부터(검색 요약이 인용한 고객센터 FAQ — 원문 페이지 직접 열람은 실패, **확인 필요**) | 30일 이내 = 소멸 예정 표시, 7일·3일 전 알림톡(같은 출처, 확인 필요) | support.kakaopay.com 페이포인트 FAQ |
| 네이버페이 | 무상 적립 포인트(환불 불가) vs 유상 충전(출금 가능) — 블로그·Q&A 근거 | **확인 필요**(적립/충전 간 순서 못 찾음) | 10년 설명이 다수(공식 약관 미확인, **확인 필요**) | 블로그·a-ha Q&A(비공식) |
| 공정위 신유형 상품권 표준약관 | (참고 규범) | — | 구매 7일 내 전액, 금액형은 60%(1만 원 이하 80%) 이상 사용 시 잔액 환불, 만료 후 5년 내 90%(2025-09 개정: 5만 원 초과 95%, 적립금 환불 100%), 만료 7일 전 포함 3회 이상 이메일·문자 통지 | korea.kr 2015-04-02 보도, 2025-09 개정 보도(농민신문·일간NTN) |

→ 채택: **무료(보너스)를 먼저, 같은 종류 안에선 만료 빠른 순**(OpenAI 현행·Google Play·카카오페이 공통 방향). 표준약관과 다른 점(90% 고정, 알림 1회·앱 내)은 **변호사 검토 항목**으로 REVIEW §2 R1·R4에 적었다 — 사장님 결정을 바꾸지 않는다.

## 8-1. 출처
- 코드 조사: 2026-09-26, 두 저장소 읽기 전용. 파일·줄은 SPEC §0.
- 사장님 결정: `코빌원/_next/DECISIONS_20260925.md` "AI 토큰 약관" 줄.
- 문서 형식: `docs/design/budget-execution/`.
