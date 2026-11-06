# PGR2D 실행 보고서

## 1. 최신 커밋 이력 (`git log --oneline -12`)

```text
632121bc fix(finance): PGR2D ES2020 미만 대상 BigInt 리터럴 호환성 보정
da20de14 feat(finance): PGR2D 외화-원화 환산 및 환율 반올림 설정 조회 구현
58be53fc feat(fx): PGR2D 환율 일일 수집 및 환율 조회 엔드포인트 구현
a8d87ead feat(cron): PGR2D 예약 실행 인증 및 realtime-dispatch 엔드포인트 구현
c48cb6a2 feat(realtime): PGR2D 실시간 신호 적재 및 브로드캐스트 발행기 구현
d0b81d84 feat(api): 수주 금액 안전정수 범위 검증 및 BigInt 부가세 계산 반영 (Item 9)
e497ea9e fix(http): 멱등 키 사전 선점 INSERT 및 행 잠금 기반 동시성 경쟁 제어 (Item 8)
e6092673 feat(auth): 토큰 알고리즘 RS256/ES256 고정, issuer/aud/exp 필수 검증 (Item 7)
37032030 fix(db): stock_movement LOT 열 보강 및 LOT 잔액·HOLD 가용량 검증 반영 (Item 6)
fd631259 fix(db): 세금계산서 및 급여 문서 상태 강등 방어 트리거 구현 (Item 5)
26460280 fix(db): begin_impersonation 컬럼 매핑 수정 및 대리접속 검증 시험 추가 (Item 4)
6d171e84 test(pg): begin_request 비활성/정지 멤버십 및 타사 지점 거부 시험 추가 (Item 3)
```

## 2. 최신 커밋 제목 (`git log -1 --format=%s`)

```text
fix(finance): PGR2D ES2020 미만 대상 BigInt 리터럴 호환성 보정
```

## 3. 항목별 구현 및 검증 결과

1. **신호 적재 (`db/migrations/0006_realtime_fx.sql`)**
   - `app.emit_realtime_signal()` 트리거 함수 구현 (`SECURITY DEFINER`, `search_path = app, pg_temp`).
   - `sales_order`, `shipment`, `journal_entry`, `stock_movement` 4개 테이블에 `AFTER INSERT OR UPDATE FOR EACH ROW` 트리거 부착.
   - PII 및 업무 데이터 배제: 테이블에 payload, name, amount 열 부재 검증 통과. 트랜잭션 ROLLBACK 시 신호 0건 검증 완료.

2. **발행 함수 (`db/migrations/0006_realtime_fx.sql`)**
   - `app.realtime_signal` 테이블에 `claim_token uuid` 열 추가.
   - `app.claim_realtime_signals(p_limit int)`: `FOR UPDATE SKIP LOCKED` 기반 임대(60초) 및 claim_token 발급. p_limit(1~500) 범위 검증.
   - `app.complete_realtime_signal(p_id uuid, p_claim_token uuid, p_ok boolean)`: 임대 만료 후 토큰 불일치 시 0건 갱신(false 반환). 성공 시 `PUBLISHED`, 10회 실패 시 `FAILED`, 그 외 지수 백오프(`least(2^attempt_count, 600)초`) 재시도 설정.

3. **발행기 (`src/server/realtime/broadcast.ts`, `src/server/realtime/dispatch.ts`, `publishChange.ts`)**
   - `sendBroadcast`: Supabase Realtime Broadcast REST 엔드포인트 (`POST /realtime/v1/api/broadcast`) 호출. 5초 타임아웃, Bearer 및 apikey 헤더 주입, 서비스 키 로그 마스킹.
   - `dispatchRealtimeSignals`: ① 트랜잭션 1 claim -> ② 트랜잭션 밖 단일 sendBroadcast -> ③ 트랜잭션 2 complete.
   - 전달 보장: 최소 1회(At-least-once). 임대 만료·네트워크 장애 시 동일 신호 재전송 가능하며 수신자는 `event_version`으로 중복 무시.
   - 설정 누락 방어: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` 누락 시 claim 전 즉시 차단(attempt_count 무변경).
   - `publishChange.ts` 빈 함수 정리 및 `ChangeSignal` 인터페이스 보존.

4. **예약 실행 인증 (`src/server/cron/requireCronSecret.ts`, `/api/v2/cron/realtime-dispatch`)**
   - `x-cron-secret` 헤더와 `CRON_SECRET` 환경변수를 `crypto.timingSafeEqual`로 안전 비교. 길이 불일치/누락 시 401, 미설정 시 500 차단.
   - `POST /api/v2/cron/realtime-dispatch` 엔드포인트 연동 완료.

5. **환율 수집 (`src/server/fx/koreaExim.ts`, `/api/v2/cron/fx-collect`)**
   - `fetchKoreaEximRates`: 한국수출입은행 API 조회. `JPY(100)` 통화 단위 100 파싱, `Number` 부동소수점을 전면 배제하고 `BigInt` 기반 순수 문자열 십진 나눗셈으로 소수점 10자리까지 정밀 계산. KRW 행 및 비정상 통화 제외.
   - `app.store_exchange_rates`: ACTIVE 상태 회사들에만 일괄 적재, 동일 일자 중복 실행 시 멱등하게 0건 처리.
   - `POST /api/v2/cron/fx-collect`: KST 기준일 수집, 휴일 빈 배열(`NO_DATA`) 및 에러 방어 처리 완료.

6. **환율 조회 (`src/app/api/v2/exchange-rates`)**
   - `GET /api/v2/exchange-rates?currency=USD&date=YYYY-MM-DD` 구현 (`defineRoute`, `readOnly: true`).
   - 테넌트 격리(`company_id`), 7일 초과 환율 조회 시 404 `RATE_NOT_FOUND` 반환 검증 완료.

7. **원화 환산 (`src/server/finance/money.ts`)**
   - `convertToKrw`: 정규식 형식 검증(`AMOUNT_REGEX`, `RATE_REGEX`), BigInt 고정소수점 14자리 정밀 곱셈, 절댓값 대칭 ROUND / FLOOR / CEIL 반올림, 64비트 정수 오버플로우 방어.
   - `readFxRounding`: 회사 설정 조회, 설정 부재 시 기본값 `DEFAULT_FX_ROUNDING = 'ROUND'` 적용, 비정상 설정('BANKER' 등) 시 즉시 에러 발생.

8. **공식 문서 추정 확인 여부**
   - Supabase Broadcast REST 형식: **미확인** (로컬 가짜 HTTP 서버 격리 시험 수행, 외부망 미호출)
   - 수출입은행 응답 형식: **미확인** (로컬 가짜 HTTP 서버 격리 시험 수행, 외부망 미호출)

## 4. 검증 결과 요약

```text
=== PGR2D Vitest (5개 테스트 스위트 전체 17개 시험 통과) ===
Test Files  5 passed (5)
Tests       17 passed (17)
- tests/pg/pgr2d_signal.test.ts (신호 적재, 롤백, PII 배제, 발행 200/500/10회 FAILED)
- tests/pg/pgr2d_dispatch.test.ts (설정 누락 방어, 임대 만료 재선점, 150개 배치 분할, 병렬 중복 방지)
- tests/pg/pgr2d_cron_auth.test.ts (CRON_SECRET 500/401 길이/내용 검증 및 200 통과)
- tests/pg/pgr2d_fx.test.ts (환율 수집, 중복 방어, NO_DATA, 3일/8일/타사 환율 조회)
- tests/pg/pgr2d_money.test.ts (BigInt 환산 연산, 형식 위반 검증, 회사 fx_rounding 조회)

=== Line Guard (모든 신규/수정 파일 200줄 이하) ===
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.

=== TypeScript & ESLint ===
npx tsc --noEmit -p . : exit 0 (0 errors)
npx eslint : exit 0 (0 warnings, 0 errors)
```
