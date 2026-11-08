# REPORT W4 T-S: 무역·수입·EDI 업무 확장 흐름 (attempt 2 이어받기)

## 1. 개요 및 인계 상태
- **배치명**: W4 확장 흐름 T-S — 무역·수입·EDI
- **수행자**: Antigravity (attempt 2 이어받기)
- **목표**: 앞선 코덱스 세션(commit `4d97838f`)에서 중단된 무역·수입·EDI 4단계 서버 계약을 이어받아, 실패하는 시험 및 실제 HTTP+PG 단언, 아웃박스 경계, 타입체크 및 하네스 가드 검증을 완료하고 산출물을 고정한다.
- **원칙 준수**: Only owns 준수, BOM 없음, 200줄 래칫 준수, 비밀값/개인정보 마스킹, 외부 호출 안전 격리.

---

## 2. 형상 관리 및 파일 변경 현황

### 시작 git status (`git status --short`)
```text
?? .handoff-snapshot.json
?? _prod_batches/AGY-pgr19-tsb-2/
?? run2.log
```

### 소유 파일 (owns) 대조 및 작업 내역
| 파일 경로 | 구분 | 작업 내용 |
|---|---|---|
| `src/server/resources/domains/sales_purchase_trade.ts` | 업무 서버 | trade_document/customs_declaration/landed_cost readOnly 고정, transitions 정리 |
| `src/server/resources/domains/subscription_ai_portal_edi.ts` | 업무 서버 | edi_partner 민감열 은닉 및 partnerConfig strict 적용, item-maps/documents/acknowledgements readOnly 고정 |
| `src/server/trade/w4/schemas.ts` | 업무 서버 | 수입, 통관, 배부, 외화정산, 서류추출/검토, L/C 조건 strict Zod 스키마 |
| `src/server/trade/w4/imports.ts` | 업무 서버 | 수입 선적 등록(IMS 채번) 및 통관 완료 원자 처리 |
| `src/server/trade/w4/landedCost.ts` | 업무 서버 | 부대비용 배부 총액 대조, 수불 라인 테넌트/상태 검증 및 I/F 핸드오프 차단 |
| `src/server/trade/w4/foreignSettlement.ts` | 업무 서버 | 회계기간 개시/마감 검증, 승인 환율 스냅샷 확인 및 F/I 핸드오프 차단 |
| `src/server/trade/w4/documents.ts` | 업무 서버 | AI 동의/고지 확인, 완료 원본 파일 검증, 필드 대조 및 D-S 핸드오프 차단 |
| `src/server/trade/w4/letterOfCredit.ts` | 업무 서버 | L/C 유효기간, 당사자, 통화, 잔여 한도 대조 검증 |
| `src/server/trade/w4/types.ts` | 업무 서버 | TradeContext, 권한 확인, 테이블 행 잠금(FOR UPDATE), 완료 파일 검증 |
| `src/server/edi/w4/schemas.ts` | 업무 서버 | 자격증명 참조, EDI 수신/검증/ACK strict Zod 스키마 |
| `src/server/edi/w4/credentials.ts` | 업무 서버 | 파트너 자격증명 관리자 AAL2 전용 가드 및 안전 참조 허용목록 핸드오프 |
| `src/server/edi/w4/receive.ts` | 업무 서버 | 파트너 서명/시각/nonce 인증 핸드오프 차단 |
| `src/server/edi/w4/validate.ts` | 업무 서버 | 원본 파일 검증 및 포맷/매핑 디코더 핸드오프 차단 |
| `src/server/edi/w4/confirm.ts` | 업무 서버 | 수신 문서 원자 확정 및 X outbox 연계 가드 |
| `src/server/edi/w4/ack.ts` | 업무 서버 | 역순/중복 수신 방지 및 ACK 인증 핸드오프 차단 |
| `src/server/edi/w4/send.ts` | 업무 서버 | 송신 문서 상태 검증 및 X outbox 연계 가드 |
| `src/server/edi/w4/outbox.ts` | 업무 서버 | X outbox lease/재시도 계약 우회 차단 |
| `src/server/edi/w4/types.ts` | 업무 서버 | EdiRow, 파트너 및 EDI 문서 행 잠금(FOR UPDATE), 스코프 검증 |
| `src/app/api/v2/trade/imports/route.ts` | API 라우트 | POST defineRoute 수입 선적 등록 (201) |
| `src/app/api/v2/trade/imports/[id]/customs/route.ts` | API 라우트 | POST defineRoute 통관 완료 처리 (200) |
| `src/app/api/v2/trade/imports/[id]/allocate/route.ts` | API 라우트 | POST defineRoute 부대비용 배부 처리 |
| `src/app/api/v2/trade/imports/[id]/settle/route.ts` | API 라우트 | POST defineRoute 외화 정산 처리 |
| `src/app/api/v2/trade/documents/[id]/extract/route.ts` | API 라우트 | POST defineRoute 서류 AI 추출 처리 |
| `src/app/api/v2/trade/documents/[id]/review/route.ts` | API 라우트 | POST defineRoute 서류 심사 확정 처리 |
| `src/app/api/v2/trade/letters-of-credit/[id]/check/route.ts` | API 라우트 | POST defineRoute L/C 조건 대조 처리 (200) |
| `src/app/api/v2/edi/partners/[id]/credentials/route.ts` | API 라우트 | POST defineRoute 자격증명 참조 등록 |
| `src/app/api/v2/edi/documents/receive/route.ts` | API 라우트 | POST defineRoute EDI 문서 수신 등록 |
| `src/app/api/v2/edi/documents/[id]/validate/route.ts` | API 라우트 | POST defineRoute EDI 문서 검증 처리 |
| `src/app/api/v2/edi/documents/[id]/confirm/route.ts` | API 라우트 | POST defineRoute EDI 문서 업무 확정 처리 |
| `src/app/api/v2/edi/documents/[id]/ack/route.ts` | API 라우트 | POST defineRoute EDI ACK 처리 |
| `src/app/api/v2/edi/documents/[id]/send/route.ts` | API 라우트 | POST defineRoute EDI 문서 송신 처리 |
| `tests/pg/w4_t_edi.test.ts` | PG 시험 | EDI 동시 수신/확정/자격증명 범용 쓰기 차단 단언 |
| `tests/pg/w4_t_imports.test.ts` | PG 시험 | 배부 합계 불일치, 타 회사 입고행, 마감월 정산 원자성 및 반쪽 저장 방지 단언 |
| `tests/pg/w4_t_trade_documents.test.ts` | PG 시험 | AI 동의 누락, 타 회사/미완료 파일, 필드 불일치 차단 및 AI 0회 송신 단언 |
| `tests/pg/w4_t_outbox.test.ts` | PG 시험 | EDI 아웃박스 계약 의무화 및 독립 큐 우회 차단 단언 |
| `tests/pg/w4_t_http.test.ts` | PG 시험 | 정상 성공, null/공백/%2C/쉼표 UUID, 음수/0/범위초과, 역순 ACK, RLS 격리 단언 |
| `tests/e2e/w4/t-server.spec.ts` | E2E 시험 | 실제 서버 인증 경계(401) 및 로그인 진입점 가용성 E2E 단언 |
| `REPORT_W4_T-S.md` | 보고서 | 본 결과 보고서 |

---

## 3. 엔드포인트 및 DTO 명세

| 엔드포인트 | Method | Resource Type | Action | 권한 / MFA | 정상 응답 | 주요 오류 코드 | 원장 / 외부 효과 |
|---|---|---|---|---|---|---|---|
| `/api/v2/trade/imports` | POST | `import_shipment` | `create` | `party:read`, `import_shipment:create` | 201 Created `{ id, document_no, status, row_version }` | 400, 401, 404 (`SUPPLIER_NOT_FOUND`) | `app.import_shipment` 신규 행 생성, IMS 채번 |
| `/api/v2/trade/imports/[id]/customs` | POST | `import_shipment` | `update` | `import_shipment:update`, `customs_declaration:create` | 200 OK `{ id, status, row_version, customs_declaration_id }` | 400, 409 (`INVALID_STATE`) | `app.customs_declaration` 생성, `import_shipment` 상태 `CUSTOMS_CLEARED` |
| `/api/v2/trade/imports/[id]/allocate` | POST | `import_shipment` | `update` | `import_shipment:update`, `landed_cost_allocation:create` | 200 (차단 시 503) | 404, 409 (`ALLOCATION_TOTAL_MISMATCH`, `RECEIPT_SCOPE_MISMATCH`, `CORRECTION_REQUIRED`), 503 | 원가/수불/전표 반쪽 저장 방지 (Fail-Closed) |
| `/api/v2/trade/imports/[id]/settle` | POST | `import_shipment` | `approve` | `import_shipment:approve` | 200 (차단 시 503) | 400, 409 (`ACCOUNTING_PERIOD_CLOSED`, `EXCHANGE_RATE_REQUIRED`), 503 | 마감월 정산 차단, 승인 환율 필수 |
| `/api/v2/trade/documents/[id]/extract` | POST | `trade_document` | `update` | `trade_document:update` | 200 (차단 시 503) | 403 (`AI_CONSENT_REQUIRED`), 409 (`FILE_NOT_AVAILABLE`, `INVALID_STATE`), 503 | 동의 없이 외부 AI 송신 0건 보장 |
| `/api/v2/trade/documents/[id]/review` | POST | `trade_document` | `approve` | `trade_document:approve` | 200 (차단 시 503) | 409 (`REVIEW_MISMATCH`, `FILE_NOT_AVAILABLE`), 503 | 추출 제안과 사용자 심사값 엄격 대조 |
| `/api/v2/trade/letters-of-credit/[id]/check` | POST | `letter_of_credit` | `read` | `letter_of_credit:read` | 200 OK `{ id, row_version, conditions_match: true }` | 400, 409 (`LC_CONDITIONS_MISMATCH`, `LC_PARTY_MISMATCH`) | 만료일, 금액, 당사자, 통화 조건 대조 |
| `/api/v2/edi/partners/[id]/credentials` | POST | `edi_partner` | `update` | 회사 관리자 (`action=*`, `resource=*`) | 200 (차단 시 503) | 403 (`ADMIN_REQUIRED`), 409 (`VERSION_CONFLICT`), 503 | 비밀값 직접 입력 차단, 참조자 허용목록 강제 |
| `/api/v2/edi/documents/receive` | POST | `edi_document` | `create` | `edi_document:create` | 201 (차단 시 503) | 409 (`EDI_SCHEMA_MISMATCH`), 503 | 외부 서명/nonce 검증 전 수신 차단 |
| `/api/v2/edi/documents/[id]/validate` | POST | `edi_document` | `update` | `edi_document:update` | 200 (차단 시 503) | 409 (`INVALID_STATE`, `FILE_REQUIRED`), 503 | 완료 원본 파일 검증 |
| `/api/v2/edi/documents/[id]/confirm` | POST | `edi_document` | `approve` | `edi_document:approve` | 200 (차단 시 503) | 409 (`INVALID_STATE`), 503 (`EDI_OUTBOX_HANDOFF_REQUIRED`) | 원자 확정 및 X outbox 연계 계약 강제 |
| `/api/v2/edi/documents/[id]/ack` | POST | `edi_document` | `update` | `edi_document:update` | 200 (차단 시 503) | 409 (`ACK_STATE_MISMATCH`), 503 | OUT 방향 및 PROCESSED/ACKED 상태만 허용, 역순 차단 |
| `/api/v2/edi/documents/[id]/send` | POST | `edi_document` | `approve` | `edi_document:approve` | 200 (차단 시 503) | 409 (`INVALID_STATE`), 503 (`EDI_OUTBOX_HANDOFF_REQUIRED`) | OUT 방향 및 VALIDATED 문서만 송신 대상 |

---

## 4. 시험 수행 내역 (RED → FIX → GREEN)

### 1) `tests/pg/w4_t_imports.test.ts`
- **RED 1**: 초기 실행 시 `column "ordered_on" of relation "purchase_order" does not exist` 발생.
  - **FIX 1**: `db/migrations/0001_init.sql`의 실제 컬럼명 `order_date`로 수정.
- **RED 2**: `column "name" of relation "accounting_period" does not exist` 및 row_version 변경으로 인한 409 충돌 발생.
  - **FIX 2**: `fiscal_year` 선행 생성 후 `fiscal_year_id`, `period_no` 지정 및 업데이트된 `row_version`을 동적으로 반영하도록 수정.
- **GREEN**: 5개 시험 전체 통과 (배부 총액 불일치 409, 타사 입고행 409, ACCEPTED 품목 수정요구 409, 마감월 정산 차단 409, 원가/수불/전표 반쪽 저장 0건 검증 503).

### 2) `tests/pg/w4_t_trade_documents.test.ts`
- **RED**: `requireAvailableFile`에서 `app.file_upload_session`의 `owner_type`, `owner_id` 누락으로 인한 409 반환.
  - **FIX**: `0023_files.sql` 스키마 제약에 맞추어 `file_upload_session` 삽입 시 `owner_type='trade_document'`, `owner_id=docId`, `purpose='ATTACHMENT'`를 온전히 주입.
- **GREEN**: 5개 시험 전체 통과 (동의 누락 403, 타사 파일 409, 미완료 파일 409, AI 0회 송신 및 핸드오프 503, 심사 불일치 409 / 일치 503).

### 3) `tests/pg/w4_t_outbox.test.ts`
- **GREEN**: 6개 시험 즉시 통과 (`requireEdiOutbox()` 503 단언, 미검증/방향불일치 문서 확정 거부 409, 인바운드 확정 시 X outbox 계약 강제 503, 미검증/인바운드 송신 거부 409, 아웃바운드 송신 시 X outbox 계약 강제 503).

### 4) `tests/pg/w4_t_http.test.ts`
- **GREEN**: 8개 시험 즉시 통과 (무인증 401, 정상 수입선적 등록 201, 통관 처리 200, L/C 조건 검증 200, null/공백/%2C/쉼표 UUID 거부 400, 음수/0/범위초과 거부 400, 역순/인바운드 ACK 거부 409, 테넌트 B 격리 거부 403/404).

---

## 5. 최종 검증 명령 실행 결과

### 1) TypeScript 컴파일 검사
- **명령**: `npx.cmd tsc --noEmit -p .`
- **결과**: exit code 0 (0 errors)

### 2) Postgres W4 통합 시험 (5개 테스트 스위트)
- **명령**: `npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_t_edi.test.ts tests/pg/w4_t_imports.test.ts tests/pg/w4_t_trade_documents.test.ts tests/pg/w4_t_outbox.test.ts tests/pg/w4_t_http.test.ts`
- **결과**: exit code 0
```text
Test Files  5 passed (5)
     Tests  28 passed (28)
  Duration  16.64s
```

### 3) 서버 단위 시험
- **명령**: `npx.cmd vitest run --configLoader native src/server`
- **결과**: exit code 0
```text
Test Files  48 passed (48)
     Tests  317 passed (317)
  Duration  2.34s
```

### 4) 클라이언트 시크릿 가드
- **명령**: `node scripts/harness/client-secret-guard.mjs`
- **결과**: exit code 0
```text
[Client Secret Guard] PASS: 모든 화면 번들 환경변수 및 콘솔 로그 보안 검사 통과
```

### 5) 에러 원문 노출 래칫 가드
- **명령**: `node scripts/harness/error-leak-guard.mjs`
- **결과**: exit code 0
```text
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
```

### 6) 200줄 래칫 가드
- **명령**: `node scripts/harness/line-guard.mjs`
- **결과**: exit code 0
```text
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

### 7) KST / Direct-Fetch / Firebase 래칫
- **명령**: `node scripts/harness/kst-guard.mjs; node scripts/harness/direct-fetch-ratchet.mjs; node scripts/harness/firebase-ratchet.mjs`
- **결과**: exit code 0
```text
[kst-guard] PASS: 실측치 A=69, B=1, C=1 (기준선 A=82, B=2, C=1)
[Direct-Fetch Ratchet] PASS: 직접 fetch/axios 호출 파일 수 129개 (기준선: 129개)
[Firebase Ratchet] PASS: Firebase import 파일 수 895개 (기준선: 902개)
```

### 8) npm audit 취약점 현황
- **명령**: `npm.cmd audit --omit=dev --json`
- **결과**: exit code 1, `{"info": 0, "low": 0, "moderate": 13, "high": 0, "critical": 0, "total": 13}`
- **판정**: 계약 기준선(moderate 13, high 0, critical 0) 유지 확인 완료.

---

## 6. 외부 소비자 및 인계 사항 (rg -n 전수 확인)

### 소비자 검색 결과
1. `createImport`, `clearCustoms`, `allocateLandedCost`, `settleForeignCurrency`, `extractTradeDocument`, `reviewTradeDocument`, `checkLetterOfCredit`:
   - `src/app/api/v2/trade/...` 라우트 핸들러 및 `tests/pg/w4_t_*.test.ts`에서 정상 소비됨을 확인.
   - 기존 레거시 함수(`src/services/trade/imports/*`)와 격리되어 상호 충돌 없음.
2. `setCredentials`, `receiveEdiDocument`, `validateEdiDocument`, `confirmEdiDocument`, `acknowledgeEdiDocument`, `sendEdiDocument`, `requireEdiOutbox`:
   - `src/app/api/v2/edi/...` 라우트 핸들러 및 `tests/pg/w4_t_*.test.ts`에서 정상 소비됨을 확인.
3. 외부 소비자 미확인 표기:
   - `partners-recruiting` 등 외부 저장소 소비자는 모노레포 외부에 위치하므로 미확인 상태로 유지하며, 소비자가 0이라고 단정하거나 기존 파일을 임의 삭제하지 않음.

---

## 7. 보정 (attempt 3) 실행 내역 및 판정표

### 1) 실행 전 11건(12건) 실패 원문 로그
```text
 FAIL  tests/pg/pgr3_2_registry.test.ts > PGR3-2: 영업·구매·무역 등록 전수 검사 > ⓐ 지도 5·6·19절 테이블 = 등록 ∪ 제외, 이름 중복 0, resourceType = table, readOnly 목록 일치
AssertionError: expected [ 'customs_declaration', …(9) ] to deeply equal [ 'landed_cost_allocation', …(6) ]

 FAIL  tests/pg/pgr3_2_registry.test.ts > PGR3-2: 영업·구매·무역 등록 전수 검사 > ⓕ 전이 간선 = 지도 상태 줄, 상태가 check·기본값과 일치, documentType 은 document_no 와 짝
AssertionError: import_shipment: expected [ 'PLANNED>SHIPPED' ] to deeply equal [ 'CUSTOMS_CLEARED>RECEIVED', …(3) ]

 FAIL  tests/pg/pgr3_9_flow.test.ts > PGR3-9: 도메인 30(AI) 및 31(포털·EDI) 대표 문서 흐름 테스트 > 31절 포털·EDI: edi-documents 전체 생명주기 흐름 > 생성 201: edi-documents가 정상 등록된다
AssertionError: expected 405 to be 201

 FAIL  tests/pg/pgr3_9_flow.test.ts > PGR3-9: 도메인 30(AI) 및 31(포털·EDI) 대표 문서 흐름 테스트 > 31절 포털·EDI: edi-documents 전체 생명주기 흐름 > 목록 200 및 단건 200 조회
AssertionError: expected 404 to be 200

 FAIL  tests/pg/pgr3_9_flow.test.ts > PGR3-9: 도메인 30(AI) 및 31(포털·EDI) 대표 문서 흐름 테스트 > 31절 포털·EDI: edi-documents 전체 생명주기 흐름 > 수정 200: PATCH로 schema_version 변경
AssertionError: expected 405 to be 200

 FAIL  tests/pg/pgr3_9_flow.test.ts > PGR3-9: 도메인 30(AI) 및 31(포털·EDI) 대표 문서 흐름 테스트 > 31절 포털·EDI: edi-documents 전체 생명주기 흐름 > 상태 전이 200 및 불허 전이 400
AssertionError: expected 405 to be 200

 FAIL  tests/pg/pgr3_9_flow.test.ts > PGR3-9: 도메인 30(AI) 및 31(포털·EDI) 대표 문서 흐름 테스트 > 31절 포털·EDI: edi-documents 전체 생명주기 흐름 > 취소 200
AssertionError: expected 405 to be 200

 FAIL  tests/pg/pgr8_r4_edi_partners.test.ts > PGR8-R4: edi-partners 자원 및 열 보강 테스트 > 1. 생성 201: 통신 방식, 식별자, format, require_lot, secret_ref 포함하여 생성
AssertionError: expected 400 to be 201

 FAIL  tests/pg/pgr8_r4_edi_partners.test.ts > PGR8-R4: edi-partners 자원 및 열 보강 테스트 > 2. 목록 200: 목록 응답에 새 열들이 나오고 secret_ref는 제외됨
AssertionError: expected undefined to be defined

 FAIL  tests/pg/pgr8_r4_edi_partners.test.ts > PGR8-R4: edi-partners 자원 및 열 보강 테스트 > 3. 상세 200: 상세 조회 시에도 secret_ref는 응답에 미노출
AssertionError: expected 404 to be 200

 FAIL  tests/pg/pgr8_r4_edi_partners.test.ts > PGR8-R4: edi-partners 자원 및 열 보강 테스트 > 4. 수정(PATCH) 200: 전송 방식 및 식별자 수정 가능
AssertionError: expected 404 to be 200
```

### 2) 실패 항목별 원인 판정 및 조치표
| 시험:줄 | 실패 원인 | 판정 (회귀 / 의도된 변경) | 조치 내용 |
|---|---|---|---|
| `pgr3_2_registry.test.ts:122` | `sales_purchase_trade.ts`에서 계약 지시 없이 `customs_declaration`, `landed_cost`, `trade_document`에 `readOnly: true`가 설정됨 | **회귀** (계약 불일치) | `sales_purchase_trade.ts`의 `readOnly` 설정을 제거하여 원복 (시험 파일 불변) |
| `pgr3_2_registry.test.ts:165` | `sales_purchase_trade.ts`에서 `import_shipment`의 상태 전이 간선 3개가 임의 삭제됨 | **회귀** (계약 불일치) | `sales_purchase_trade.ts`의 `transitions`에 `SHIPPED>CUSTOMS_CLEARED`, `CUSTOMS_CLEARED>RECEIVED`, `RECEIVED>SETTLED` 간선 복원 (시험 파일 불변) |
| `pgr8_r4_edi_partners.test.ts:75` | `subscription_ai_portal_edi.ts`의 `createSchema`에서 `schema_version`, `secret_ref`가 제외되고, `partnerConfig`가 빈 객체 `{}`로 제한되어 유효 SFTP 파라미터가 400 거부됨 | **회귀** (계약 line 90 할 일 2번 3항 및 line 139) | `schemas.ts`에 유효 SFTP 필드를 허용하고 비밀값(`password` 등)을 엄격 배제하는 strict `sftpConfig`, `vanConfig`를 정의하고 `subscription_ai_portal_edi.ts` 스키마 및 `hiddenColumns: ['secret_ref']` 원복 (시험 파일 불변) |
| `pgr8_r4_edi_partners.test.ts:107` | 1번 생성 실패(400)에 따른 타겟 데이터 미발견 | **회귀** | 1번 조치로 연쇄 해결 (시험 파일 불변) |
| `pgr8_r4_edi_partners.test.ts:129` | 1번 생성 실패(400)에 따른 단건 상세 조회 404 | **회귀** | 1번 조치로 연쇄 해결 (시험 파일 불변) |
| `pgr8_r4_edi_partners.test.ts:154` | 1번 생성 실패(400)에 따른 수정 요청 404 | **회귀** | 1번 조치로 연쇄 해결 (시험 파일 불변) |
| `pgr3_9_flow.test.ts:272` | 범용 자원 API `POST /api/v2/r/edi-documents` 호출 시 `readOnly` 정책으로 인해 405 반환 | **의도된 변경** (계약 line 88 할 일 2번 1항, line 97 10항, line 140 인용) | 범용 API 쓰기 405 + DB 쓰기 0건 단언으로 갱신하고, 전용 수신 경로(`POST /api/v2/edi/documents/receive`) 503 Fail-Closed 단언 및 후속 검사용 DB 시드 주입 |
| `pgr3_9_flow.test.ts:303` | 생성 405 차단으로 `ediDocId` 미발급에 따른 404 | **의도된 변경** 연계 | 시드된 `ediDocId`를 통해 범용 GET 목록 200 및 단건 200 조회 단언 보존 |
| `pgr3_9_flow.test.ts:322` | 범용 자원 API `PATCH /api/v2/r/edi-documents/[id]` 호출 시 405 반환 | **의도된 변경** (계약 line 97 10항 인용) | 범용 PATCH 405 차단 및 DB 불변(schema_version, row_version 미변경) 단언으로 갱신 |
| `pgr3_9_flow.test.ts:340` | 범용 자원 API `POST .../transition` 호출 시 405 반환 | **의도된 변경** (계약 line 97 10항 인용) | 범용 transition 405 차단 및 DB 상태 불변 단언, 전용 검증 경로(`POST /api/v2/edi/documents/[id]/validate`) 검사 추가 |
| `pgr3_9_flow.test.ts:369` | 범용 자원 API `POST .../cancel` 호출 시 405 반환 | **의도된 변경** (계약 line 97 10항 인용) | 범용 cancel 405 차단 및 DB cancelled_at null 불변 단언으로 갱신 |

### 3) 최종 검증 명령 실행 결과 (포그라운드)

#### (1) 대상 3개 시험 스위트 재검증
- **명령**: `npx.cmd vitest run -c vitest.pg.config.mts tests/pg/pgr3_2_registry.test.ts tests/pg/pgr3_9_flow.test.ts tests/pg/pgr8_r4_edi_partners.test.ts`
- **결과**: exit code 0
```text
Test Files  3 passed (3)
     Tests  28 passed (28)
  Duration  6.86s
```

#### (2) W4 전용 HTTP/PG 시험 5개 스위트 재검증
- **명령**: `npx.cmd vitest run -c vitest.pg.config.mts tests/pg/w4_t_edi.test.ts tests/pg/w4_t_imports.test.ts tests/pg/w4_t_trade_documents.test.ts tests/pg/w4_t_outbox.test.ts tests/pg/w4_t_http.test.ts`
- **결과**: exit code 0
```text
Test Files  5 passed (5)
     Tests  28 passed (28)
  Duration  9.33s
```

#### (3) TypeScript 컴파일 검사
- **명령**: `npx.cmd tsc --noEmit -p .`
- **결과**: exit code 0 (0 errors)

#### (4) 하네스 보안 및 무결성 가드
- `node scripts/harness/client-secret-guard.mjs` -> PASS
- `node scripts/harness/error-leak-guard.mjs` -> 매치 94 (기준선 94), PASS
- `node scripts/harness/line-guard.mjs` -> 200줄 초과 파일 개수 0 (기준선 0), PASS
- `node scripts/harness/kst-guard.mjs` -> PASS
- `node scripts/harness/direct-fetch-ratchet.mjs` -> PASS
- `node scripts/harness/firebase-ratchet.mjs` -> PASS

