# F2 매출 대시보드 — SPEC

## 1. 지표 정의 (KST 월 기준, 원 단위 정수)
| 지표 | 정의 |
|---|---|
| 월 결제액 | 그 달 `payments.paid_at` 인 결제의 `amount` 합 − 그 달 확정 환불액 |
| MRR | 그 달 말 `subscriptionStatus=ACTIVE` 회사들의 **월 환산 구독료** 합(연 결제는 ÷12, 좌석·모듈 포함). 월 환산 계산은 `purchased_modules`·요금표(`SystemConfig/Pricing`) 기준 — 구현 첫 단계에서 결제 문서로 월 환산이 가능한지 확인, 불가하면 "결제액 기준 MRR"로 정의 변경 open |
| ARR | MRR × 12 |
| 신규/확장/축소/이탈 MRR | 전월 대비 회사별 MRR 차이 분류 |
| 이탈률 | 그 달 ACTIVE→CANCELED/EXPIRED 회사 수 ÷ 전월 말 ACTIVE 수 |
| 체험→유료 전환율 | 그 달 체험 종료(`trial_ends_at`) 회사 중 30일 안 첫 결제 비율 |
| 모듈별 매출 | `purchased_modules` 비율 배분(배분 규칙 표기) |

## 2. 데이터
`AdminMetrics/monthly_{YYYYMM}` 스냅샷(이미 `AdminMetrics` 컬렉션 존재 — 기존 구조 확인 후 필드 추가). 매일 크론(관리자 앱 `vercel.json` 추가)이 **당월만** 재계산, 지난달은 월초 1회 확정 후 불변. 재계산 API(슈퍼관리자, 사유 필수, 감사로그).

## 3. API·화면
GET `/api/admin/revenue?from=YYYYMM&to=YYYYMM`. 화면 `/revenue`: 상단 KPI 6장(MRR·ARR·순증감·이탈률·전환율·당월 환불), 12개월 막대(MRR 구성), 모듈별 표, CSV 내보내기(`exportCsv`). 차트는 관리자 앱 기존 차트 라이브러리(없으면 recharts — 의존성 추가는 open).

## 4. 시험
지표 계산 순수 함수 단위시험(연 결제 ÷12, 환불 차감, 월 경계 KST 23:59/00:00, 체험 전환 30일 경계), 확정 월 불변, 크론 인증.

## 공통
- 경로는 MERGE-ADMIN 이후 기준 `apps/admin/src/...`. 인증 `verifyAdmin`(슈퍼관리자/관리자 역할 — 기존 `apps/admin/src/lib/api-auth.ts`), MFA 확인된 세션만.
- 모든 쓰기 API: zod 검증, `AdminLogs` 감사 기록(누가·무엇을·전/후 — 비밀값은 마지막 4자리만), 레이트리밋 `checkRateLimit`, 오류는 공통 오류 응답(원문 노출 금지).
- 화면: 관리자 앱은 i18n 없음(한국어 고정). 파일 ≤199줄, 훅/컴포넌트 분리.
