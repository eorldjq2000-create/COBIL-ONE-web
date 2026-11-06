# REPORT: PGR2B — 범용 타 ERP 가져오기 엔진

## 1. 커밋 이력 (`git log --oneline -12`)
```
37acdb21 fix(import): PGR2B zod record 스키마 및 exceljs Buffer 타입 교정
bae801b1 test(import): PGR2B 전체 흐름, 롤백, 경합, 거부, 프리셋 통합 시험 추가
e6cd92ed feat(import): PGR2B 가져오기 API 라우트 및 비즈니스 엔진 구현
160aa0b4 feat(import): PGR2B 0004_import_engine 마이그레이션(상태 가드 및 참조 카운트) 구현
eca1f924 feat(import): PGR2B 대상 등록(party, item) 및 레지스트리 구현
6cc06c8a feat(import): PGR2B CSV 및 XLSX 파서 구현
d0b81d84 feat(api): 수주 금액 안전정수 범위 검증 및 BigInt 부가세 계산 반영 (Item 9)
e497ea9e fix(http): 멱등 키 사전 선점 INSERT 및 행 잠금 기반 동시성 경쟁 제어 (Item 8)
e6092673 feat(auth): 토큰 알고리즘 RS256/ES256 고정, issuer/aud/exp 필수 검증 (Item 7)
37032030 fix(db): stock_movement LOT 열 보강 및 LOT 잔액·HOLD 가용량 검증 반영 (Item 6)
fd631259 fix(db): 세금계산서 및 급여 문서 상태 강등 방어 트리거 구현 (Item 5)
26460280 fix(db): begin_impersonation 컬럼 매핑 수정 및 대리접속 검증 시험 추가 (Item 4)
```

## 2. 최신 커밋 제목 (`git log -1 --format=%s`)
```
fix(import): PGR2B zod record 스키마 및 exceljs Buffer 타입 교정
```

## 3. 검증 결과 (Verify Execution Output)
```
[TypeScript Check]
npx tsc --noEmit -p .
Exit Code: 0 (No type errors)

[Vitest Pgr2b Test Suite]
npx vitest run -c vitest.pg.config.mts pgr2b
 RUN  v4.1.12 C:/tmp/pgr2b

 Test Files  11 passed (11)
      Tests  29 passed (29)
   Start at  02:47:55
   Duration  18.70s (transform 289ms, setup 0ms, import 4.52s, tests 12.00s, environment 1ms)
Exit Code: 0

[Line Guard]
node scripts/harness/line-guard.mjs
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
Exit Code: 0

[ESLint]
npx eslint "src/server/**/*.ts" "src/app/api/v2/**/*.ts" "tests/pg/**/*.ts" --max-warnings=0
Exit Code: 0 (0 warnings, 0 errors)

[Git Diff Integrity]
- Deleted expect(): 0
- Added skip/only/todo: 0
- Modified/deleted in tests/pg: 0
- Total ts files over 200 lines: 0
- Protected files diff (0001, 0002, src/server/http): 0 diff
Exit Code: 0
```

## 4. 항목별 결과
1. **원본 파일 미보관**: `file_object`에 버킷 `pending-r2`, 객체 키 `imports/<job_id>/<sha256>`, 메타데이터(크기, MIME, SHA256 해시, `PENDING_UPLOAD`)만 기록하고 본문 행 데이터는 `import_row.raw_data`를 원천으로 처리 완료.
2. **CSV·XLSX 파서 (`src/server/import/parse.ts`, `csv.ts`, `xlsx.ts`)**:
   - CSV: UTF-8(BOM 제거), 따옴표/쉼표/줄바꿈/이스케이프 `""`, 빈 행 건너뜀, 비 UTF-8 `ENCODING_UNSUPPORTED` 방어.
   - XLSX: exceljs 기반 첫 시트 첫 행 컬럼 파싱, 날짜 셀 KST(`Asia/Seoul`) `YYYY-MM-DD` 변환 완료.
   - 공통: `DUPLICATE_COLUMN`, `TOO_MANY_ROWS` (>50,000), `FILE_TOO_LARGE` (>20MB) 방어 완료.
3. **대상 등록 (`src/server/import/targets/`)**:
   - `party.ts`: `party_code` (필수, ≤50), `legal_name` (필수, ≤200), `trade_name`, `tax_number` (선택, 하이픈 제거 뒤 10자리 정규식 검증), `normalized_name` 생성, 소프트 취소(`cancelled_at/by/cancel_reason` 3열 동시 갱신) 구현.
   - `item.ts`: `sku` (필수, ≤64), `name` (필수, ≤200), `base_uom_code` (`app.uom` 조회 검증, 누락 시 `UOM_NOT_FOUND` 오류), `tracking_type` (기본 `NONE`), 소프트 취소 구현.
   - `registry.ts`: `getTarget(type)` 매핑 및 미등록 타입 에러 처리.
4. **0004_import_engine.sql 마이그레이션**:
   - `import_row` 상태 전이 가드 트리거 (`PENDING` -> `VALID` | `FAILED`, `VALID` -> `IMPORTED` | `FAILED` | `VALID`, `FAILED` -> `VALID` | `FAILED`, `IMPORTED` -> `ROLLED_BACK`만 허용, `ROLLED_BACK` 최종 고정; `IMPORTED` 행의 `normalized_data` 및 `target_id` 수정 차단).
   - `import_job` 상태 전이 가드 트리거 (`UPLOADED`->`MAPPED`->`VALIDATING`->`PREVIEW_READY`|`FAILED`->`IMPORTING`->`PARTIAL`|`COMPLETED`|`FAILED`->`ROLLED_BACK` 등 전이표 가드).
   - `source_key` null 유일 제약 교체: 부분 고유 인덱스 `WHERE source_key IS NOT NULL` 생성 완료.
   - 권한: `cobil_app`에 대해 `import_preset`·`import_job`·`import_row`·`import_reconciliation`·`import_rollback` DELETE/TRUNCATE REVOKE, `import_mapping`만 DELETE 허용.
   - `app.count_references`: `SECURITY DEFINER` 함수로 외래키 역참조 건수 동적 집계 및 `cobil_app` EXECUTE 권한 부여 완료.
5. **API 라우트 구현**:
   - `POST /api/v2/imports`: base64 디코딩, 파일 크기 검증, SHA256, 파싱, 500행 단위 묶음 INSERT.
   - `PUT /api/v2/imports/[id]/mapping`: `preset_id` 또는 `mappings` 검증, 필수 필드 누락 시 400 `MAPPING_INCOMPLETE`.
   - `POST /api/v2/imports/[id]/validate`: `MAPPED` 또는 `PARTIAL`(FAILED 행 대상) 검증, source_key 작업 내 중복 및 회사 내 `ALREADY_EXISTS` 검증.
   - `GET /api/v2/imports/[id]/preview`: 상태별 페이징 조회.
   - `POST /api/v2/imports/[id]/run`: 행별 SAVEPOINT를 통한 부분 실패 격리, 오류 코드 안전 반환, `import_reconciliation` UPSERT.
   - `POST /api/v2/imports/[id]/rollback`: 대상 참조 여부 검사(`TARGET_IN_USE` 409), 취소 열 기반 소프트 롤백, 중복 롤백 방어(409).
   - `POST /api/v2/import-presets`, `GET /api/v2/import-presets`: 버전 번호 자동 증가(동시성 충돌 시 409 `VERSION_CONFLICT`).
6. **테스트 슈트 (11개 파일, 29개 테스트 전건 통과)**:
   - `pgr2b_parse.test.ts`: 따옴표, 줄바꿈, BOM, 빈 행, 중복 열, 행 수 경계(50,000/50,001), 인코딩, XLSX 날짜 파싱.
   - `pgr2b_migration.test.ts`: source_key null 허용 및 부분 고유 인덱스, 상태 전이 가드 트리거.
   - `pgr2b_references.test.ts`: cobil_app 권한 검증, `app.count_references` 집계.
   - `pgr2b_party_flow.test.ts`: 10행 전체 흐름 (정상 7, 필수 누락 1, 사업자번호 9자리 1, 중복 1 -> 7 VALID, 3 FAILED -> PARTIAL).
   - `pgr2b_partial_retry.test.ts`: 부분 실패 및 원인 제거 후 재검증/재실행.
   - `pgr2b_rollback_inuse.test.ts`: 외래키 참조 시 `TARGET_IN_USE` 409 거절.
   - `pgr2b_rollback_normal.test.ts`: 소프트 롤백, 재롤백 409, 재업로드 시 `ALREADY_EXISTS`.
   - `pgr2b_rejection.test.ts`: 403 권한 없음, 404 타 테넌트, 409 상태 부적합, 400 매핑 누락, 413 크기 초과 및 쓰기 0 단언.
   - `pgr2b_concurrency.test.ts`: run 동시 실행 시 1건 409 격리, 멱등 키 업로드 1회 기록.
   - `pgr2b_item_preset.test.ts`: UOM 검증 실패 `UOM_NOT_FOUND`, 프리셋 버전 관리 및 매핑 템플릿 적용.

## 5. 남는 위험 (Residual Risks)
1. **원본 파일 미보관**: `defineRoute`가 핸들러 진입 전 트랜잭션을 여는 구조적 제약으로 인해, 외부 스토리지(R2) 쓰기는 이번 범위에서 제외되었으며 메타데이터만 `file_object`에 보관됩니다. (향후 R2 연동 묶음에서 처리 필요)
2. **취소 후 키 재사용 불가**: 업무 불변식에 따라 취소된 대상(`app.party`, `app.item`)도 유일 제약을 계속 점유하므로, 되돌려진 파일을 그대로 재업로드할 경우 `ALREADY_EXISTS`로 거부됩니다.
3. **50,000행 제한**: 대용량 파싱 및 메모리 보호를 위해 단일 파일당 50,000행 상한이 적용되어 있습니다. 50,000행을 초과하는 대규모 마이그레이션 데이터는 분할 업로드가 필요합니다.
4. **base64 업로드 크기 한계**: `defineRoute`가 JSON 본문만 지원함에 따라 엑셀/CSV 바이너리를 base64 문자열로 인코딩하여 전송하므로 약 33%의 페이로드 오버헤드가 발생하며 20MB 제한이 적용됩니다.
