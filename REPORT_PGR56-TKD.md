# PGR56-TKD 보고서: v2 AI 실행 토큰 잔액 확인·차감

## 1. 바뀐 파일과 줄 수
모든 파일은 200줄 미만(199줄 이하) 래칫 기준을 만족합니다.

| 파일 경로 | 상태 | 줄 수 | 설명 |
|---|---|---|---|
| `src/server/ai/w4/tokens.ts` | 새 파일 | 31줄 | 10토큰 잠금(`pg_advisory_xact_lock`) 및 잔액 검증(402), `token_ledger` 차감 함수 구현 |
| `src/server/ai/w4/execute.ts` | 수정 | 129줄 | `lockAndAssertTokens` 선행 호출 및 성공 후 `debitAiTokens` 호출 연결 |
| `src/server/ai/w4/outbound.test.ts` | 수정 | 181줄 | 모의 클라이언트에 advisory lock 및 token_ledger 쿼리 mock 분기 추가 |
| `tests/pg/w4_d_ai_boundary.test.ts` | 수정 | 191줄 | beforeAll에 Company A용 100,000 토큰 GRANT 시드 추가 |
| `tests/pg/w4_d_http.test.ts` | 수정 | 155줄 | beforeAll에 Company A용 100,000 토큰 GRANT 시드 추가 |
| `tests/pg/w4_d_u7_ai_search.test.ts` | 수정 | 137줄 | beforeAll에 Company A용 100,000 토큰 GRANT 시드 추가 |
| `tests/pg/pgr56_ai_token_debit.test.ts` | 새 파일 | 169줄 | T1~T5 AI 토큰 차감, 잔액 부족 거부, 게이트웨이 실패 롤백, 트랜잭션 동시성 격리 시험 |
| `REPORT_PGR56-TKD.md` | 새 파일 | - | 작업 결과 보고서 |

## 2. §0 구현 전 실패 확인 시험 목록
§1 구현 전 `tests/pg/pgr56_ai_token_debit.test.ts`를 선행 작성하고 실행하여 실패를 기계적으로 확인하였습니다:
- `T1 성공 차감`: 토큰 차감 로직 미구현으로 `token_ledger` 행 부재로 실패 (`AssertionError: expected [] to have a length of 1 but got +0`)
- `T2 잔액 부족`: 잔액 부족 검사 미구현으로 402 에러 미발생으로 실패 (`AssertionError: expected undefined to be an instance of HttpError`)
- `T4 동시 실행`: 동시성 잠금 및 차감 부재로 두 트랜잭션 모두 성공하여 실패 (`AssertionError: expected undefined to be 402`)
- `T5 잔액 경계`: 토큰 차감 미수행으로 잔액 10 유지되어 실패 (`AssertionError: expected 10 to be +0`)
*(참고: T3 게이트웨이 실패 시험은 구현 전에도 AI_USAGE가 적립되지 않아 통과)*

## 3. verify 단계별 결과

| 단계 | 명령 | 결과 | 상세 |
|---|---|---|---|
| 1. TypeScript | `npx tsc --noEmit -p .` | **PASS (exit 0)** | 타입 에러 0건 |
| 2. PG 단위/회귀 시험 | `npx vitest run -c vitest.pg.config.mts tests/pg/pgr56_ai_token_debit.test.ts tests/pg/w4_d_ai_boundary.test.ts tests/pg/w4_d_http.test.ts tests/pg/w4_d_u7_ai_search.test.ts tests/pg/w4_b_rights.test.ts tests/pg/me_profile.test.ts` | **PASS (exit 0)** | 6개 파일 35개 시험 전부 통과 |
| 3. Outbound 단위 시험 | `npx vitest run src/server/ai/w4/outbound.test.ts` | **PASS (exit 0)** | 1개 파일 3개 시험 전부 통과 |
| 4. Line Guard | `node scripts/harness/line-guard.mjs` | **PASS (exit 0)** | 200줄 초과 파일 개수: 0 (기준선: 0) |
| 5. ESLint Flat | `npm run lint` | **PASS (exit 0)** | errors=0, warnings=220 |

## 4. 시험 이름별 PASS 목록

### `tests/pg/pgr56_ai_token_debit.test.ts`
- PASS: T1 성공 차감: 잔액 1000에서 1회 호출 시 10토큰 차감되어 잔액 990
- PASS: T2 잔액 부족: 잔액 5에서 실행 시 402 INSUFFICIENT_TOKENS 거부 및 부수효과 0
- PASS: T3 게이트웨이 실패: safeFetch 500 시 AI_USAGE 적립 없이 롤백 및 잔액 보존
- PASS: T4 동시 실행: 잔액 10에서 2개 트랜잭션 동시 실행 시 1개 성공, 1개 402 거부
- PASS: T5 잔액 경계: 정확히 10토큰 남았을 때 1회 성공하고 잔액 0

### `tests/pg/w4_d_ai_boundary.test.ts`
- PASS: opt-out (정책 미동의/부재) 시 AI 실행 차단 및 외부 송신 0회
- PASS: 동의 만료(valid_to 경과) 정책인 경우 AI 실행 차단 및 외부 송신 0회
- PASS: 허용되지 않은 모델 또는 목적 요청 시 실행 차단 및 외부 송신 0회
- PASS: 유효 정책 + 비민감 프롬프트 요청 시 정상 통과 및 감량/로깅 기록
- PASS: 금지 PII(주민번호/계좌번호) 포함 프롬프트 요청 시 400 에러 및 외부 송신 0회

### `tests/pg/w4_d_http.test.ts`
- PASS: GET /api/v2/analytics/bi 정상 인증 시 BI 지표 반환
- PASS: GET /api/v2/analytics/kpi 정상 인증 시 KPI 지표 반환
- PASS: GET /api/v2/analytics/export 정상 인증 시 CSV 다운로드 반환
- PASS: POST /api/v2/ai/execute 정상 프롬프트 실행 및 상호작용 피드백 E2E
- PASS: GET/POST /api/v2/ai/policy 및 usage 조회 E2E

### `tests/pg/w4_d_u7_ai_search.test.ts`
- PASS: POST /api/v2/ai/execute DASHBOARD_AI_SEARCH 목적 요청 성공 및 usage/audit 기록
- PASS: 비정상/미지원 목적(PURPOSE) 요청 시 400 거부 및 외부 송신 0회

### `tests/pg/w4_b_rights.test.ts`
- PASS: 6개 테스트 전원 통과

### `tests/pg/me_profile.test.ts`
- PASS: 12개 테스트 전원 통과

### `src/server/ai/w4/outbound.test.ts`
- PASS: AI 실행 시 오직 src/server/outbound의 safeFetch만 통과하고 직접 fetch는 호출되지 않는다
- PASS: 프롬프트 유도 공격(URL 탈취/주소 변경 지시)에도 외부 송신 호스트는 고정 유지된다
- PASS: 로그 및 에러 발생 시 비밀키나 평문 개인정보가 누출되지 않는다

## 5. 남은 막음 표
없음
