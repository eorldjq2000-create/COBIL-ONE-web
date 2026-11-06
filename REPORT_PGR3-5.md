# PGR3-5 작업 완료 보고서

## 1. 등록한 자원 수 / 테이블 수
- **총 25개 테이블 / 25개 자원 (100% 등록 완료)**
- **14절 품질·클레임 (10개 테이블 / 10개 자원)**:
  - `quality-specs` (`quality_spec`)
  - `quality-spec-items` (`quality_spec_item`)
  - `quality-inspections` (`quality_inspection`)
  - `quality-results` (`quality_result`, readOnly)
  - `nonconformances` (`nonconformance`)
  - `capas` (`capa`)
  - `quality-holds` (`quality_hold`)
  - `calibrations` (`calibration`)
  - `quality-certificates` (`quality_certificate`)
  - `quality-claims` (`quality_claim`)
- **15절 회계·전표·기간·채권채무·마감잠금 (10개 테이블 / 10개 자원)**:
  - `fiscal-years` (`fiscal_year`)
  - `accounting-periods` (`accounting_period`, readOnly)
  - `module-closing-locks` (`module_closing_lock`)
  - `accounts` (`account`)
  - `accounting-dimensions` (`accounting_dimension`)
  - `journal-entries` (`journal_entry`)
  - `journal-lines` (`journal_line`, readOnly)
  - `open-items` (`open_item`, readOnly)
  - `open-item-allocations` (`open_item_allocation`, readOnly)
  - `exchange-rate-snapshots` (`exchange_rate_snapshot`, readOnly)
- **16절 세무·전자세금계산서·부가세 (5개 테이블 / 5개 자원)**:
  - `tax-invoices` (`tax_invoice`)
  - `tax-invoice-lines` (`tax_invoice_line`, readOnly)
  - `tax-transmission-attempts` (`tax_transmission_attempt`, readOnly)
  - `vat-returns` (`vat_return`)
  - `vat-return-lines` (`vat_return_line`, readOnly)

## 2. 빠뜨린 테이블과 이유
- **빠뜨린 테이블 없음 (0건)**: 도메인 지도 14·15·16절에 명시된 25개 대상 테이블 전부 등록 완료.

## 3. readOnly 로 둔 테이블 목록
1. `quality_result`: 검사 판정 및 측정값 기록 원장 (검사 확정 후 변경 불가 이력 성격)
2. `accounting_period`: CLOSED 회계연도의 하위 기간을 범용 쓰기로 우회하는 것을 차단하고 기간 마감 무결성 보장
3. `journal_line`: 확정 문서(전표)의 하위 분개선 테이블 (차대변 일치 및 DB 무결성 트리거 보호)
4. `open_item`: 확정 분개선에서 파생된 채권채무 원장
5. `open_item_allocation`: 오픈아이템 배부/정산 원장 (정정은 역배부 행으로만 보정)
6. `exchange_rate_snapshot`: 환율 스냅샷 원장 (거래 시점 확정 환율)
7. `tax_invoice_line`: 확정 문서(세금계산서)의 하위 품목행 테이블 (공급가/세액 불변성 유지)
8. `tax_transmission_attempt`: 홈택스/팝빌 전자세금계산서 전송 시도 이력 및 결과 로그
9. `vat_return_line`: 부가세 신고서의 입력 스냅샷 행 원장 (신고 확정 후 금액 불변)

## 4. 도메인 지도와 스키마가 어긋난 곳
- `quality_claim`의 `claimed_amount_krw`: 도메인 지도에는 단가/금액 공통 규칙 언급만 있으나, 실제 스키마는 `claimed_amount_krw bigint not null default 0 check(claimed_amount_krw >= 0)`으로 원화 정수형 금액임.
- `journal_entry`: 도메인 지도의 `DRAFT -> POSTED` 상태 전이 외에, POSTED 상태에서는 `protect_posted_journal` 트리거에 의해 어떠한 UPDATE/DELETE도 차단됨(정정은 역분개 전표 발행). 따라서 취소(cancel)는 DRAFT 상태에서만 가능하며, 확정 후에는 API 수준에서 수정/취소 불가.
- `tax_invoice`: 도메인 지도 상태 `DRAFT -> ISSUED -> QUEUED -> TRANSMITTED/FAILED`. 스키마 트리거는 ISSUED 단계에서 거래처 정보 및 공급가액, legal_snapshot을 필수 검사하며, ISSUED 이후 금액·당사자 수정 전면 차단.

## 5. git log --oneline -10
```
a88ab08e fix(tests): PGR3-5 병렬 레인 DB 마이그레이션 경합 재시도 추가
3c6896bc docs(resources): PGR3-5 작업 완료 보고서 작성
76b14975 feat(resources): PGR3-5 도메인 지도 16절 세무 자원 및 전수/흐름 시험 등록
ff3b9045 feat(resources): PGR3-5 도메인 지도 15절 회계·전표 자원 등록
bcca108f feat(resources): PGR3-5 도메인 지도 14절 품질·클레임 자원 등록
2af7b4d2 docs(resources): PGR3-0c 작업 완료 보고서 작성
6f953032 fix(resources): PGR3-0c v2/r 라우트 핸들러 params 타입 단일 Promise 로 통일
33904663 fix(resources): PGR3-0c 민감 열 정규식 숨김 규칙 보강
b754f1a1 fix(resources): PGR3-0c status 없는 테이블 목록 SQL 생성 보정
9459d794 merge: PGR3-0b 통합
```

## 6. git log -1 --format=%s
```
fix(tests): PGR3-5 병렬 레인 DB 마이그레이션 경합 재시도 추가
```

## 7. verify 실제 실행 결과 (끝 20줄)
```
$ npx vitest run tests/pg/pgr3_5_registry.test.ts tests/pg/pgr3_5_flow.test.ts -c vitest.pg.config.mts
 RUN  v4.1.12 C:/tmp/pgr3-5

 Test Files  2 passed (2)
      Tests  10 passed (10)
   Start at  05:13:22
   Duration  4.65s (transform 328ms, setup 0ms, import 975ms, tests 3.16s, environment 0ms)

$ node scripts/harness/line-guard.mjs
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.

$ npx eslint src/server tests/pg --max-warnings=0
(exit 0, clean)

$ node scripts/harness/error-leak-guard.mjs
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.

$ git diff --quiet 2af7b4d2 -- db src/server/http src/server/auth src/server/db src/app src/server/resources/index.ts src/server/resources/registry.ts src/server/resources/types.ts src/server/resources/sql.ts src/server/resources/redact.ts src/server/resources/domains/master.ts
(exit 0, clean)
```
