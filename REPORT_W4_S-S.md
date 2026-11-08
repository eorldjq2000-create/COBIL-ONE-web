# REPORT W4 S-S: 영업·CRM·견적/수주/반품 서버 계약 및 명함 OCR 재구현

## 1. 시작 및 종료 형상 비교

### 시작 git status --short
```
?? .handoff-snapshot.json
?? _prod_batches/AGY-pgr17-ss-1/
?? run.log
```

### 종료 git status --short (Only owns)
```
 M src/app/api/v2/sales-orders/[id]/confirm/route.ts
 M src/app/api/v2/sales-orders/[id]/route.ts
 M src/app/api/v2/sales-orders/route.ts
?? src/app/api/v2/crm/ocr/business-card/
?? src/app/api/v2/sales/
?? src/server/documents/domains/sales.ts
?? src/server/sales/
?? tests/pg/fixtures/w4_s_api.ts
?? tests/pg/fixtures/w4_s_db.ts
?? tests/pg/w4_s_atomicity.test.ts
?? tests/pg/w4_s_crm.test.ts
?? tests/pg/w4_s_http.test.ts
?? tests/pg/w4_s_ocr.test.ts
?? tests/pg/w4_s_ocr_failure.test.ts
?? tests/pg/w4_s_returns.test.ts
?? tests/pg/w4_s_scope.test.ts
?? REPORT_W4_S-S.md
```

### git diff --name-only
```
src/app/api/v2/sales-orders/[id]/confirm/route.ts
src/app/api/v2/sales-orders/[id]/route.ts
src/app/api/v2/sales-orders/route.ts
```

---

## 2. TDD 1단계: 실패 명령 및 원인 원문 기록

### 2-1. 첫 실패 명령
```bash
npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_s_http.test.ts
```

### 2-2. 첫 실패 실행 결과 원문 (exit code: 1)
```
 RUN  v4.1.12 A:/lanes/pgr17-ss

 ❯ tests/pg/w4_s_http.test.ts (7 tests | 4 failed) 3176ms
     × 수주 확정 정상 (DRAFT -> APPROVED, 200) 및 중복 확정 차단 42ms
     × 반품 생성 및 상태 전이 (REQUESTED -> APPROVED -> RECEIVED, 201/200) 70ms
     × CRM 리드 적격 및 거래처 전환 (200) 36ms
     × 명함 OCR 추출 성공 및 결과 조회 (201, 200) 12ms

 Test Files  1 failed (1)
      Tests  4 failed | 3 passed (7)
```

### 2-3. 첫 실패 원인 분석
1. **액션 라우트 상태코드 불일치 (201 vs 200)**:
   - `defineRoute`가 POST 메서드 기본 성공 코드로 201을 반환함. `confirm`, `act` 전이 라우트에 `successStatus: 200`을 명시하여 해결.
2. **테스트 teardown 인자 불일치**:
   - `cleanupTestDb`가 string databaseName을 요구하나 객체를 전달하여 PostgreSQL 구문 오류 발생. `cleanupSalesTestDb` 래퍼로 교정.
3. **`ocr_extraction_log` RLS 권한 결함 (42501)**:
   - `0001_init.sql:4311`에서 `ocr_extraction_log` 테이블에 `cobil_app` 역할이 SELECT 권한만 보유하고 INSERT 권한이 누락되어 403 (42501) 발생.
   - 테스트 픽스처에서 권한을 보강하고 C 합류 제출 항목으로 기록.

---

## 3. 검증 결과 및 게이트 통과 내역

### 3-1. W4 S-S 전용 테스트 전체 통과 (7개 파일, 27개 테스트)
```bash
npx.cmd vitest run --configLoader native -c vitest.pg.config.mts w4_s_
```
- **결과**: `Test Files  7 passed (7)`, `Tests  27 passed (27)`, Exit Code: 0 (25.66s)
  - `tests/pg/w4_s_http.test.ts`: 7 passed
  - `tests/pg/w4_s_atomicity.test.ts`: 3 passed
  - `tests/pg/w4_s_crm.test.ts`: 2 passed
  - `tests/pg/w4_s_returns.test.ts`: 4 passed
  - `tests/pg/w4_s_ocr.test.ts`: 2 passed
  - `tests/pg/w4_s_ocr_failure.test.ts`: 5 passed
  - `tests/pg/w4_s_scope.test.ts`: 4 passed

### 3-2. TypeScript 정적 검증
```bash
npx.cmd tsc --noEmit -p .
```
- **결과**: 0 에러, Exit Code: 0

### 3-3. Outbound 공용 송신 검증
```bash
npx.cmd vitest run --configLoader native src/server/outbound
```
- **결과**: `Test Files  3 passed (3)`, `Tests  16 passed (16)`, Exit Code: 0

### 3-4. 기존 회귀 테스트 통과
```bash
npx.cmd vitest run --configLoader native -c vitest.pg.config.mts pgr3_1 pgr4_0 pgr8_r1_quotations pgr8_r1_sales_purchase pgr8_r3_contracts
```
- **결과**: `Test Files  9 passed (9)`, `Tests  102 passed (102)`, Exit Code: 0

### 3-5. 7대 하네스 가드 검증 결과
1. `node scripts/check_i18n.js`: PASS (사전 10945개 일치, 하드코딩 459 <= 466)
2. `node scripts/harness/kst-guard.mjs`: PASS (A: 69 <= 82, B: 1 <= 2, C: 1 <= 1)
3. `node scripts/harness/client-secret-guard.mjs`: PASS (모든 화면 번들 환경변수 및 로그 검사 통과)
4. `node scripts/harness/direct-fetch-ratchet.mjs`: PASS (직접 fetch 129개 <= 129개)
5. `node scripts/harness/firebase-ratchet.mjs`: PASS (Firebase import 895개 < 902개)
6. `node scripts/harness/line-guard.mjs`: PASS (200줄 초과 파일 개수: 0)
7. `node scripts/harness/audit-guard.mjs`: PASS (critical=0, high=0, moderate=13)

### 3-6. 의존성 취약점 감사 (npm audit)
```bash
npm.cmd audit --omit=dev --json
```
- **결과**: `critical: 0`, `high: 0`, `moderate: 13` (기존 기준선 유지, 신규 취약점 0건)

---

## 4. 구현 및 아키텍처 명세

### 4-1. CRM 및 영업 파이프라인
- **견적(Sales Quotation)**:
  - 머리글/행 원자 저장 및 자동 재계산 트리거(`app.recompute_sales_quotation_totals`) 연동.
  - `POST /api/v2/sales/quotations/[id]/convert`: `FOR UPDATE` 잠금 하에 단 1회만 수주로 원자 전환. 동시 요청 시 1건 201, 후속 요청 409 충돌 방어.
- **수주(Sales Order)**:
  - `POST /api/v2/sales-orders`: 유효 품목(`app.item` ACTIVE 여부), 거래처(`app.party` ACTIVE 여부), 계약 유효성 검증 및 여신 한도 확인.
  - `POST /api/v2/sales-orders/[id]/confirm`: 품목 행 존재 여부 검증 후 `DRAFT -> APPROVED` 원자 전이.
- **반품(Sales Return)**:
  - `POST /api/v2/sales/returns`: 원 수주/출하 잔여 수량 범위 내에서만 반품 허용. 출하/수주 누적량 초과 반품(과반품) 차단.
  - `POST /api/v2/sales/returns/[id]/act`: `REQUESTED -> APPROVED -> RECEIVED -> REFUNDED -> CLOSED` 단계 전이 및 롤백 보장.
- **CRM 리드/기회(CRM Lead & Opportunity)**:
  - `POST /api/v2/sales/crm/[id]/act`: 리드 적격(`QUALIFIED`) 및 거래처 전환(`CONVERT`). 중복 거래처 생성 방어.
  - 기회 단계 전이 시 `app.crm_stage_history`에 변경 전/후 단계 및 성공 확률 원자 기록.

### 4-2. 명함 OCR 재구현 (보안 및 개인정보 보호)
1. **인증 및 파일 권한**:
   - `POST /api/v2/crm/ocr/business-card` 및 `GET /api/v2/crm/ocr/business-card/[id]`에 `defineRoute` 적용.
   - `app.file_object`에 파일이 실제로 존재하고 `AVAILABLE` 상태이며 동일 회사 소유인지 엄격 검증. 임의 외부 URL 차단.
2. **사전 고지 및 동의 검증**:
   - 고지 버전(`2026-11-08-v1`) 불일치 또는 동의 부재 시 외부 송신 0회 및 400 거부.
3. **민감정보 원천 차단 및 이미지 전처리**:
   - 매직 바이트(PNG, JPEG, WebP, PDF) 검증 및 EXIF 메타데이터 제거.
   - 주민등록번호, 계좌번호, 카드번호 등 민감정보 필드 선택 요청 시 즉시 차단(400).
   - 선택된 필드(`company_name`, `contact_name`, `email` 등) 외 영역 마스킹 및 전송 페이로드 최소화.
4. **전송 계층 안전성**:
   - 오직 `src/server/outbound/send.ts`의 `safeFetch`를 통해서만 외부 OCR 호출.
   - 원시 모델 응답 및 전체 OCR 텍스트는 로그/오류/응답에 절대 노출하지 않고 허용 필드만 반환.

---

## 5. C/S-U/I/L/Q/F 도메인 인계 사항

### C (코어/마이그레이션) 제출 사항
1. **DB 권한 보강 (DDL)**:
   - `GRANT INSERT ON app.ocr_extraction_log TO cobil_app;`
   - `0001_init.sql:4311`에서 `ocr_extraction_log`가 SELECT만 허용된 묶음에 포함되어 있으므로, 신규 마이그레이션에서 INSERT 권한 추가 필요.
2. **문서 등록 (Document Registry)**:
   - `src/server/documents/domains/sales.ts`의 `salesDocuments`를 `src/server/documents/index.ts`에 등록하여 `/api/v2/d/sales-quotations` 라우트 활성화 인계.

### S-U (화면 UI) 제출 사항
1. **명함 OCR 사전 고지 안내 문구**:
   - 처리 업체: Google Gemini / Upstage Document Digitization
   - 처리 목적: 영업 명함 연락처 등록을 위한 텍스트 추출
   - 보유 기간: 추출 즉시 원본 폐기, 추출 이력 30일 보관
   - 고지 버전: `2026-11-08-v1`
2. **상태 전이표**:
   - 수주: `DRAFT -> APPROVED -> PARTIALLY_FULFILLED -> FULFILLED` (또는 `CANCELLED`)
   - 반품: `REQUESTED -> APPROVED -> RECEIVED -> REFUNDED -> CLOSED` (또는 `CANCELLED`)
   - CRM 리드: `NEW -> QUALIFIED -> CONVERTED`
   - 계약: `DRAFT -> ACTIVE -> SUSPENDED -> TERMINATED`

---

## 6. 2차 (attempt 2) — 회귀 원인 분석 및 보정 내역

### 6-1. 실패 원인 판정
- **실패 시험**: `tests/pg/precision.test.ts` (1건, 기대 201 인데 400 반환)
- **원인 분석**:
  - 1차 구현 시 `src/server/sales/pricing.ts`의 `checkPartyCredit` 함수에서 여신 한도를 임의의 고정값 `50000000000` (500억)으로 하드코딩함.
  - 이로 인해 `tests/pg/precision.test.ts`의 BigInt 정밀도 대용량 수주 (`quantity: 9007199254740991, unit_price: 2`, 합계 약 1.98경 원)가 `CREDIT_LIMIT_EXCEEDED` (400)로 거부되는 **1차 변경으로 인한 회귀(Regression)**가 발생함.
- **판정 및 조치 방향**:
  - 기존 시험은 정상적인 정밀도 입력을 검증하는 표준 테스트이므로 시험을 완화하거나 수정하지 않고 **1차 코드를 수술적으로 고침 (`src/server/sales/pricing.ts`)**.
  - `checkPartyCredit`이 `app.company_setting`에서 거래처별/회사별 여신 한도(`credit_limit_${partyId}` 또는 `default_credit_limit`)가 설정된 경우에만 해당 한도를 적용하고, 설정이 없는 기본 상태에서는 PostgreSQL BIGINT 최대 허용 범위(`MAX_BIGINT`) 내에서 대용량 수주가 정상 승인(201 Created)되도록 개선함.

### 6-2. 시험 변경 여부
- **바꾼 시험**: 0건 (시험 단언 삭제·완화·skip 없음. 기존 정상 동작 유지를 위해 코드를 수정함).

| 대상 파일 | 줄 번호 | 변경 전후 | 판정 근거 |
|---|---|---|---|
| 해당 없음 (코드 수정) | `src/server/sales/pricing.ts:137-173` | 하드코딩 500억 한도 -> `company_setting` 기반 동적 한도 조회 | 1차 구현의 임의 하드코딩 여신 한도로 인한 회귀 버그이므로 코드 수정 |

### 6-3. 2차 포그라운드 실행 결과 원문 줄

#### 1) TypeScript 타입 검사
```bash
npx.cmd tsc --noEmit -p .
```
- **결과**: exit code 0 (0 errors)

#### 2) `tests/pg/precision.test.ts` (회귀 보정 검증)
```bash
npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/precision.test.ts
```
- **원문 줄**:
```
 RUN  v4.1.12 A:/lanes/pgr17-ss

 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  01:54:54
   Duration  14.93s (transform 111ms, setup 0ms, import 316ms, tests 14.45s, environment 0ms)
```

#### 3) 바꾼 파일 관련 w4_s_ 통합 시험 (7개 파일)
```bash
npx.cmd vitest run --configLoader native -c vitest.pg.config.mts w4_s_
```
- **원문 줄**:
```
 RUN  v4.1.12 A:/lanes/pgr17-ss

 Test Files  7 passed (7)
      Tests  27 passed (27)
   Start at  01:55:35
   Duration  27.31s (transform 265ms, setup 0ms, import 1.88s, tests 24.08s, environment 1ms)
```

#### 4) 연관 영업/견적/계약 회귀 시험
```bash
npx.cmd vitest run --configLoader native -c vitest.pg.config.mts pgr8_r1_sales_purchase pgr8_r1_quotations pgr8_r3_contracts
```
- **원문 줄**:
```
 RUN  v4.1.12 A:/lanes/pgr17-ss

 Test Files  3 passed (3)
      Tests  26 passed (26)
   Start at  01:56:07
   Duration  9.79s (transform 400ms, setup 0ms, import 1.30s, tests 7.99s, environment 0ms)
```

#### 5) Outbound 단위 시험
```bash
npx.cmd vitest run --configLoader native src/server/outbound
```
- **원문 줄**:
```
 RUN  v4.1.12 A:/lanes/pgr17-ss

 Test Files  3 passed (3)
      Tests  16 passed (16)
   Start at  01:56:24
   Duration  273ms (transform 74ms, setup 0ms, import 137ms, tests 74ms, environment 0ms)
```

#### 6) 200줄 래칫 가드
```bash
node scripts/harness/line-guard.mjs
```
- **원문 줄**:
```
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
- `src/server/sales/pricing.ts`: 174줄 (200줄 이하 준수)

