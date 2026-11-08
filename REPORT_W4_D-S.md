# REPORT W4 D-S: 대시보드·BI·AI 서버 집계 및 실행 경계 보고서

## 1. 개요 및 변경 파일 대조 (Owns 준수)
- **목적**: 대시보드·BI 다차원 분석 및 안전한 AI 실행 경계(src/server/outbound safeFetch 단일 송신, PII 마스킹, RLS 격리, 멱등 사용량 원장) 구현 완료.
- **수정 파일 (`git diff --name-only`)**:
  - `src/app/api/v2/analytics/abc/route.ts`
  - `src/app/api/v2/analytics/products/route.ts`
  - `src/server/analytics/abc.ts`
  - `src/server/analytics/dashboard.ts`
  - `src/server/analytics/overview.ts`
  - `src/server/analytics/products.ts`
- **신규 파일**:
  - `src/server/analytics/w4/` (`schemas.ts`, `bi.ts`, `kpi.ts`, `exports.ts`, `signals.ts`)
  - `src/server/ai/w4/` (`schemas.ts`, `policy.ts`, `query.ts`, `redact.ts`, `execute.ts`, `usage.ts`, `reconcile.ts`, `types.ts`, `outbound.test.ts`)
  - `src/app/api/v2/analytics/` (`bi/route.ts`, `kpi/route.ts`, `export/route.ts`)
  - `src/app/api/v2/ai/` (`execute/route.ts`, `interactions/[id]/route.ts`, `usage/route.ts`, `policy/route.ts`)
  - `tests/pg/` (`w4_d_ai_boundary.test.ts`, `w4_d_ai_usage.test.ts`, `w4_d_analytics.test.ts`, `w4_d_bi.test.ts`, `w4_d_http.test.ts`)
  - `tests/e2e/w4/d-server.spec.ts`

## 2. 검증 명령 실행 결과 (Exit Code & Test Counts)
1. `npx.cmd tsc --noEmit -p .`: exit code 0 (타입 오류 0건)
2. `npx.cmd vitest run --configLoader native src/server/analytics src/server/ai/w4`: exit code 0 (Test Files: 3 passed, Tests: 10 passed)
3. `npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_d_*.test.ts`: exit code 0 (Test Files: 5 passed, Tests: 24 passed)
   - `tests/pg/w4_d_ai_boundary.test.ts`: 5 passed
   - `tests/pg/w4_d_ai_usage.test.ts`: 4 passed
   - `tests/pg/w4_d_analytics.test.ts`: 6 passed
   - `tests/pg/w4_d_bi.test.ts`: 4 passed
   - `tests/pg/w4_d_http.test.ts`: 5 passed
4. 하네스 래칫 및 보안 가드:
   - `node scripts/harness/client-secret-guard.mjs`: PASS
   - `node scripts/harness/kst-guard.mjs`: PASS
   - `node scripts/harness/direct-fetch-ratchet.mjs`: PASS (129개 유지)
   - `node scripts/harness/firebase-ratchet.mjs`: PASS (895개 <= 기준선 902개)
   - `node scripts/harness/line-guard.mjs`: PASS (200줄 초과 파일 0개)
   - `node scripts/harness/audit-guard.mjs`: PASS (critical=0, high=0, moderate=29)
   - `node scripts/check_i18n.js`: PASS

## 3. 핵심 아키텍처 및 보안 경계 구현 요약
- **단일 Outbound 송신 강제**: AI 호출은 오직 `src/server/outbound/send.ts`의 `safeFetch`를 통해서만 수행. 직접 fetch 및 비인가 URL/호스트(`OUTBOUND_BLOCKED_HOST`) 원천 차단.
- **개인정보(PII) 사전 필터링**: 주민등록번호(`RRN`) 및 계좌번호 포함 시 사전 차단(`PROHIBITED_PII_IN_PROMPT`), 전화·이메일·카드번호 자동 마스킹.
- **불변 원장 멱등성 보장**: `app.ai_usage_ledger`는 추가 전용(Append-only) 테이블로, 동일 `idempotency_key` 충돌 시 `DO NOTHING` 처리 후 기존 원장 반환하여 이중 과금 방지.
- **지점 격리(Branch Scoping)**: 지점 사용자의 경우 대시보드, 개요, BI 피벗, KPI 집계 질의 시 본인 지점(`branch_id`) 조건이 강제 적용되어 타 지점 데이터 혼입 차단.
- **CSV 수식 주입(Formula Injection) 방어**: 내보내기 셀 값이 `=`, `+`, `-`, `@`로 시작할 경우 `'` 접두사를 부착하여 스프레드시트 악성 매크로 실행 차단.

## 4. 인계 및 후속 조치
- **인터랙션/원장 동기화**: `reconcileAiUsage`를 통해 미청구 상호작용 추적 가능.
- **후속 UI(D-U) 연계**: 신규 구축된 `/api/v2/analytics/bi`, `/api/v2/analytics/kpi`, `/api/v2/ai/execute` 엔드포인트 연동 준비 완료.
