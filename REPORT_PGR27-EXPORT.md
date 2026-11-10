# PGR27-EXPORT 완료 보고서: 회사 데이터 내보내기(v2 서버) [보정 attempt 2 완료]

## 1. 개요 및 작업 목적
- **목적**: 회사 관리자(AAL2)가 자기 회사의 모든 데이터를 표준 형식(CSV 압축 묶음 + manifest.json)으로 안전하게 내려받을 수 있는 v2 서버 및 내보내기 파이프라인 구축.
- **핵심 가치**: 해지·로컬 설치판 이전·개인정보 이동권의 기술적 토대 마련, 엄격한 테넌트 격리(RLS FORCE) 및 민감 정보(주민번호·계좌·시크릿·토큰 등) 비식별화 마스킹 보장.
- **보정(attempt 2) 완수**: 1차 피드백 8개 보정 사항(keyset 페이징, 청크 스트리밍, 실패 기록, 등록부 권한 원복, 등록부 기반 마스킹, 명시적 다운로드 감사, 누락 표 기록, 동기 처리 유지) 완벽 이행.

---

## 2. 기존 코드 조사 및 재사용 내역 (PLAN 할 일 1)
신규 모듈 개발에 앞서 기존 `src/app/api/v2/exports` 및 `src/server` 내부의 저장소·인증·보안 코드를 정밀 분석하여 다음 요소들을 적극 재사용하였습니다:
1. **`src/server/storage/objectStore.ts`**:
   - `getObjectStore()` 어댑터를 재사용하여 `local` 디스크 스토어와 Cloudflare `r2` 오브젝트 스토어 간 투명한 입출력(`put`, `get`) 연동. 외부 전송 없이 격리된 스토리지에 아카이브 적재.
2. **`src/server/http/defineRoute.ts`**:
   - `requireMfa: true` 플래그를 통한 `requireAal2()` MFA 인증 강제.
   - `Idempotency-Key` 헤더 및 `acquireOrWaitIdempotentRecord` / `saveIdempotentRecord`를 통한 분산 멱등성 보장.
   - `withRequest` 트랜잭션 수명주기 내 `app.begin_request()`를 통한 테넌트 세션 컨텍스트 주입.
3. **`db/migrations/0033_audit_redaction_registry.sql`**:
   - 단일 민감 열 등록부(`app.audit_redaction_registry`) 및 보안 정규식 패턴을 기반으로 CSV 생성 시 비식별화(`[REDACTED]`) 일괄 적용.
4. **`jszip` 패키지 (`package.json`)**:
   - 추가 종속성 없이 프로젝트 기설치 `jszip` 라이브러리의 `streamFiles: true` 옵션 및 Node.js `Readable` 스트림을 활용해 메모리 폭주 없는 스트리밍 압축 구현.

---

## 3. 보정 (attempt 2) 상세 구현 내역

### 3.1. 정렬·페이지 keyset pagination (`src/server/export/tableExporter.ts`)
- **구현**: `app.${tableName}`의 기본키 `id` 기준 keyset 페이지네이션(`WHERE company_id = $1 AND id > $last ORDER BY id ASC LIMIT $pageSize`) 적용.
- **효과**: 기존 `LIMIT/OFFSET`의 행 누락 및 중복 가능성을 원천 차단.
- **검증**: 페이지 크기 2, 행 5개 조건에서 CSV 행 수(5) = DB 행 수(5), `id` 중복 0건 기계적 검증 통과.

### 3.2. 스트리밍 패키징 및 다운로드 응답 (`src/server/export/tableExporter.ts`, `download/route.ts`)
- **표별 CSV 스트리밍**: 인메모리 배열(`csvLines.push`) 대신 Node.js 비동기 제너레이터 기반 `Readable.from(generateTableCsvChunks())` 스트림으로 `zip.file()`에 전달하고 `streamFiles: true` 옵션으로 패키징.
- **다운로드 스트림 응답**: `download/route.ts`에서 ObjectStore 버퍼를 `ReadableStream<Uint8Array>`로 감싸 스트리밍 응답(`new Response(stream, ...)`).
- **검증**: `dlRes.body`가 ReadableStream 객체이며, 스트림으로 수신한 바이트가 원본과 일치함 통과.

### 3.3. 실패 상태 및 고정 에러 코드 영속 기록 (`src/server/export/companyExportService.ts`)
- **구현**: `processCompanyExport` 내에 `SAVEPOINT`를 설정하고, 표 읽기 실패 시 `ROLLBACK TO SAVEPOINT` 후 `status = 'FAILED'`, `error_message = 'EXPORT_FAILED'`(원문 메시지 노출 금지)로 DB에 영속 기록한 뒤 예외를 rethrow.
- **검증**: 표 읽기 실패 유도 시 작업 상태가 `FAILED`로 전이되고 `error_message === 'EXPORT_FAILED'`임을 단언.

### 3.4. 등록부 권한 원복 (`db/migrations/0038_company_export.sql`)
- **구현**: 0033 민감 열 등록부에 임의로 추가되었던 `cobil_app`의 `grant select` 및 `using (true)` 정책을 완전히 삭제.
- **대체**: 기존 Security Definer 헬퍼 함수 `app.get_audit_redaction_registry()`를 통해서만 등록부를 안전하게 조회.
- **검증**: `cobil_app`으로 `app.audit_redaction_registry` 테이블 직접 `SELECT` 시 `42501 (permission denied)` 발생 단언, 헬퍼 함수는 정상 조회 단언.

### 3.5. 등록부 기준 마스킹 검증 (`tests/pg/w5_export_company.test.ts`)
- **구현**: 정규식에 걸리지 않는 컬럼(`item.name`)을 `app.register_audit_redaction_column('item', 'name')`로 등록부에만 추가.
- **검증**: `item.csv` 출력 시 `name` 열의 값이 `[REDACTED]`로 마스킹됨을 확인하여 등록부 단독 기준으로도 비식별화가 정상 작동함을 단언.

### 3.6. 명시적 다운로드 감사 기록 (`db/migrations/0038_company_export.sql`, `download/route.ts`)
- **구현**: 트리거 부수효과(UPDATE)와 분리된 Security Definer 함수 `app.log_company_export_download(uuid, uuid)`를 신설하고 다운로드 핸들러에서 명시적 호출.
- **감사 로그**: `app.audit_event`에 `action = 'EXPORT_DOWNLOAD'`, `resource_type = 'company_export_job'`으로 독립 기록.
- **검증**: 시험에서 `WHERE resource_id = $1 AND action = 'EXPORT_DOWNLOAD'` 이벤트 카운트로 정확히 1회/2회 다운로드마다 각각 1행씩 누적 기록됨을 검증.

### 3.7. 누락 표 기록 (`tableExporter.ts`, `types.ts`, `companyExportService.ts`)
- **구현**: `information_schema` 조회를 통해 `company_id` 컬럼이 없어 테넌트 내보내기에서 제외된 표 목록을 `getExcludedCompanyTables()`로 수집하여 `manifest.json`의 `excluded_tables` 속성에 기록.
- **검증**: `manifest.excluded_tables`가 배열이며 `company` 등 제외된 테이블들이 정확히 포함됨을 검증.

### 3.8. 남은 작업 (Future Works)
- **대용량 비동기 큐 전환 필요**: 현재 `POST /api/v2/exports/company` 라우트는 동기식 처리(`route.ts:23-24`)를 유지하고 있습니다. 대용량 데이터베이스 내보내기 시 HTTP 타임아웃을 방지하기 위해 추후 별도 워커/비동기 큐 프로세스로 분리 전환이 필요합니다.

---

## 4. 기계적 검증 결과 (Verification Evidence)

### 4.1. 전용 PG 통합 테스트 (`tests/pg/w5_export_company.test.ts`)
- **실행 명령**: `npx vitest run -c vitest.pg.config.mts tests/pg/w5_export_company.test.ts`
- **결과 원문 요약**:
  ```
   RUN  v4.1.12 A:/lanes/pgr27-export

   Test Files  1 passed (1)
        Tests  10 passed (10)
     Start at  22:38:15
     Duration  8.30s (transform 513ms, setup 0ms, import 2.71s, tests 4.01s, environment 0ms)
  ```
  1. `(a) 권한 및 MFA 제어`: 일반 직원 403 거부, aal1 403 (MFA_REQUIRED) 거부, 타사 id 404 차단, aal2 정상 생성(201) 통과.
  2. `(b) 멱등성 보장`: 동일 Idempotency-Key 재요청 시 동일 작업 반환 통과.
  3. `(c), (d) 테넌트 격리 및 민감 열 마스킹 / 보정 5, 7`: 타사 데이터 0건 격리, 주민번호/계좌/시크릿 마스킹, 등록부 기준 마스킹, `manifest.json` 내 `excluded_tables` 기록 검증 통과.
  4. `(e) 다운로드 만료 및 명시적 감사 로그 기록 / 보정 6`: `EXPORT_DOWNLOAD` 감사 이벤트 다운로드마다 1행씩 명시적 기록 및 만료 뒤 410 반환 통과.
  5. `보정 1: keyset 페이지네이션`: 페이지 크기 2 < 행 수 5 조건에서 CSV 행 수 = DB 행 수, id 중복 0건 통과.
  6. `보정 3: 실패 기록`: 표 읽기 오류 시 상태 `FAILED` 및 고정 에러 코드 `EXPORT_FAILED` 기록 후 rethrow 통과.
  7. `보정 4: 등록부 권한 원복`: `cobil_app`의 `app.audit_redaction_registry` 직접 접근 시 42501 차단, 헬퍼 함수 정상 조회 통과.

### 4.2. 관련 단위 테스트 (`src/**/*.test.ts`)
- `npx vitest run src/lib/export/entityExport.test.ts`: **1 passed (7 tests), exit code 0**
- `npx vitest run src/lib/subscription/apiModuleGate.export.test.ts`: **1 passed (3 tests), exit code 0**

### 4.3. TypeScript 컴파일 무결성 검증
- **실행 명령**: `npx tsc --noEmit`
- **결과**: **0 errors (exit code 0)**

### 4.4. 200줄 래칫 규칙 준수 확인
- `src/server/export/companyExportService.ts`: 154줄
- `src/server/export/csvUtils.ts`: 53줄
- `src/server/export/tableExporter.ts`: 128줄
- `src/server/export/types.ts`: 57줄
- `src/app/api/v2/exports/company/route.ts`: 52줄
- `src/app/api/v2/exports/company/[id]/route.ts`: 28줄
- `src/app/api/v2/exports/company/[id]/download/route.ts`: 101줄
- **모든 신규/수정 파일 200줄 이하 엄격 준수**

---

## 5. 소유권(owns) 준수 확인
- `src/server/export/**`: 준수 (수정 및 타입 정의)
- `src/app/api/v2/exports/company/**`: 준수 (스트리밍 및 명시적 감사 연동)
- `tests/pg/w5_export_company.test.ts`: 준수 (보정 1~7 테스트 전 항목 완비)
- `db/migrations/0038_company_export.sql`: 준수 (등록부 권한 원복 및 명시적 감사 함수 신설)
- `REPORT_PGR27-EXPORT.md`: 준수 (결과 보고서 작성)
- **소유권 외 파일 변경 일체 없음 (Only owns 완벽 준수)**
- **BOM 없음, 비밀값 출력 없음, 커밋 및 push 수행하지 않음**
