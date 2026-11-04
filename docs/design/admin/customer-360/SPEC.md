# F1 고객사 360 화면 — SPEC

## 1. 카드와 데이터 출처 (각 읽기 limit 명시)
| 카드 | 출처 | 읽기 |
|---|---|---|
| 구독 | `Companies/{cc}`: `subscriptionStatus`(TRIAL/ACTIVE/CANCELED/EXPIRED)·`subscription_end_date`·`trial_ends_at`·`activeModules`·좌석 | 1 |
| 결제·환불 | `payments` where company_code (`payment_id, amount, purchased_modules, buyer_type, paid_at, status`) limit 10 + `SubscriptionRefundRequests`·`TokenRefundRequests` limit 5 | 3 |
| 사용량·토큰 | `TokenLots`·`CoinTransactions` 최근 limit 10 + 사용량 요금 집계(기존 usage-pricing 로직 재사용) | 2 |
| 지원 티켓 | `SupportTickets` where company_code limit 5 | 1 |
| 장애·보상 | `Incidents`·`Compensations` limit 5 | 1~2 |
| 최근 오류 | `SystemLogs`(오류) where company_code limit 10 | 1 |
| 최근 접속 | 고객앱 접근기록 컬렉션(재확인: access-log) limit 10 | 1 |
| 연동 | F0/F3 요약 | 1 |
| 담당 메모 | `Companies/{cc}/AdminNotes` (신규 하위 컬렉션 — rules 변경 목록) | 1 |
※ 위 필드 중 회사 단위 where 가 안 되는 컬렉션(company_code 필드 없음)은 구현 첫 단계에서 확인해 **해당 카드 제외 + open** (인덱스 추가는 변경 목록만).

## 2. API
GET `/api/admin/companies/{cc}/overview` → 카드별 `{items, truncated}` 한 번에(서버에서 병렬 읽기). POST/DELETE `/api/admin/companies/{cc}/notes`.

## 3. 화면
회사 상세 첫 탭 "개요": 2열 카드 그리드, 카드 머리 "전체 보기 →" 링크. 상태별(데이터 없음·권한 없음·부분 실패 — 실패 카드만 오류 표시).

## 4. 시험
읽기 횟수 상한, 부분 실패 시 나머지 카드 표시, 메모 권한·감사로그, 개인정보(전화·이메일) 마스킹 표시.

## 공통
- 경로는 MERGE-ADMIN 이후 기준 `apps/admin/src/...`. 인증 `verifyAdmin`(슈퍼관리자/관리자 역할 — 기존 `apps/admin/src/lib/api-auth.ts`), MFA 확인된 세션만.
- 모든 쓰기 API: zod 검증, `AdminLogs` 감사 기록(누가·무엇을·전/후 — 비밀값은 마지막 4자리만), 레이트리밋 `checkRateLimit`, 오류는 공통 오류 응답(원문 노출 금지).
- 화면: 관리자 앱은 i18n 없음(한국어 고정). 파일 ≤199줄, 훅/컴포넌트 분리.
