# PGR27-EXPORT 완료 보고서: 회사 데이터 내보내기(v2 서버)

## 1. 개요 및 작업 목적
- **목적**: 회사 관리자(AAL2)가 자기 회사의 모든 데이터를 표준 형식(CSV 압축 묶음 + manifest.json)으로 안전하게 내려받을 수 있는 v2 서버 및 내보내기 파이프라인 구축.
- **핵심 가치**: 해지·로컬 설치판 이전·개인정보 이동권의 기술적 토대 마련, 엄격한 테넌트 격리(RLS FORCE) 및 민감 정보(주민번호·계좌·시크릿·토큰 등) 비식별화 마스킹 보장.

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
   - 추가 종속성 없이 프로젝트 기설치 `jszip` 라이브러리를 활용해 인메모리 압축 및 청크 스트리밍 패키징 구현.

---

## 3. 구현 세부 내역

### 3.1. DB 스키마 및 RLS (`db/migrations/0038_company_export.sql`)
- **테이블**: `app.company_export_job`
  - 상태: `QUEUED`, `RUNNING`, `DONE`, `FAILED`, `EXPIRED`
  - 포맷: `CSV_ZIP`
  - 보안: `ENABLE ROW LEVEL SECURITY`, `FORCE ROW LEVEL SECURITY`, 테넌트 스코프 정책(`company_id = app.current_company_id()`).
  - 감사 트리거: `audit_mutation` 트리거 부착으로 작업 상태 변동 및 다운로드 시마다 `app.audit_event` 자동 기록.
  - 마스킹 레지스트리 함수: `app.get_audit_redaction_registry()` (Security Definer)를 통해 앱 롤(`cobil_app`)에서 안전하게 민감 열 목록 조회 지원.

### 3.2. 서버 엔진 (`src/server/export/**`)
- `types.ts` (55줄):
  - `CompanyExportJobRow`, `CompanyExportManifest`, `CreateCompanyExportSchema` 등 타입 및 Zod 스키마 정의.
- `csvUtils.ts` (52줄):
  - 특수문자/개행 CSV 이스케이프, 민감 열 정규식 매칭, `[REDACTED]` 마스킹, KST 표준 일시 생성(`nowKstIso`).
- `tableExporter.ts` (77줄):
  - 회사 소유 테이블 동적 탐색 및 페이지네이션(1,000건 단위 페이징)을 통한 메모리 폭주 방지 덤프 및 ZIP 아카이빙.
- `companyExportService.ts` (128줄):
  - 내보내기 작업 생성, 백그라운드/인라인 실행, 체크섬(SHA-256) 산출, `manifest.json` 생성, ObjectStore 저장 및 만료 처리.

### 3.3. API 라우트 (`src/app/api/v2/exports/company/**`)
- `POST /api/v2/exports/company` (`route.ts`, 51줄):
  - 작업 생성 및 즉시 처리, 멱등성 보장, 타사 ID 지정 시 404 차단.
- `GET /api/v2/exports/company` (`route.ts`):
  - 회사 소유 내보내기 작업 목록 조회.
- `GET /api/v2/exports/company/[id]` (`[id]/route.ts`, 27줄):
  - 작업 단건 상태 조회 및 만료 시 자동 상태 갱신.
- `GET /api/v2/exports/company/[id]/download` (`[id]/download/route.ts`, 87줄):
  - 다운로드 시 만료 검증(만료 시 410 반환), 다운로드 카운트/일시 갱신(감사 로그 1행 발생), binary ZIP 스트림 응답.

---

## 4. 기계적 검증 결과 (Verification Evidence)

### 4.1. 전용 PG 통합 테스트 (`tests/pg/w5_export_company.test.ts`)
- **실행 명령**: `npx vitest run -c vitest.pg.config.mts tests/pg/w5_export_company.test.ts`
- **결과**: **7 passed (7 tests), exit code 0**
  1. `(a) 권한 및 MFA 제어`:
     - 일반 직원 403 거부 통과
     - MFA 미충족(aal1) 토큰 403 (MFA_REQUIRED) 거부 통과
     - 다른 회사 id 지정 시 404 반환 및 타사 작업 행 0건 유지 통과
     - 회사 관리자(aal2) 정상 작업 생성(201) 통과
  2. `(b) 멱등성 보장`:
     - 동일한 Idempotency-Key 재요청 시 동일한 export_job 반환 및 DB 단일 레코드 유지 통과
  3. `(c), (d) 테넌트 격리 및 민감 열 마스킹`:
     - 결과 ZIP 내 다른 회사(Company B) 데이터 0건 격리 검증 통과
     - 주민번호(`resident_id_ciphertext`, `resident_id_hmac`) `[REDACTED]` 마스킹 통과
     - 계좌(`account_ciphertext`, `account_hmac`) `[REDACTED]` 마스킹 통과
     - 시크릿 참조(`secret_ref`) `[REDACTED]` 마스킹 통과
     - `manifest.json` 생성 일시(KST), 스키마 버전(`0038`), 테이블별 행 수 정합성 통과
  4. `(e) 다운로드 만료 및 감사 로그 기록`:
     - 다운로드 수행 시마다 감사 이벤트(`app.audit_event`) 1행씩 누적 기록 검증 통과
     - 만료 시각 경과 후 다운로드 요청 시 HTTP 410 (EXPIRED) 반환 및 DB 상태 갱신 통과

### 4.2. TypeScript 컴파일 무결성 검증
- **실행 명령**: `npx tsc --noEmit`
- **결과**: **0 errors (exit code 0)**

### 4.3. 라인 가드(200줄 래칫) 검증
- **실행 명령**: `node scripts/harness/line-guard.mjs`
- **결과**:
  ```
  [Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
  [Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
  ```

---

## 5. 소유권(owns) 준수 확인
- `src/server/export/**`: 전 파일 130줄 이하 신설
- `src/app/api/v2/exports/company/**`: 전 파일 90줄 이하 신설
- `tests/pg/w5_export_company.test.ts`: 신설
- `db/migrations/0038_company_export.sql`: 신설
- `REPORT_PGR27-EXPORT.md`: 신설
- **소유권 외 파일 변경 일체 없음 (Only owns 완벽 준수)**
