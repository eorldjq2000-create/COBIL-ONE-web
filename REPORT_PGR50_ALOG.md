# REPORT: PGR50-ALOG 반출 다운로드 접속기록

## 1. 변경된 파일 및 라인 요약 (owns 범위)

| 파일 | 변경 내역 | 줄 수 |
|---|---|---|
| `db/migrations/0049_access_log_download.sql` | 신규 생성: `app.record_access` 정의 업데이트 (허용 access_type에 `DOWNLOAD` 추가) | 22줄 |
| `src/server/audit/recordAccess.ts` | `recordDownload(client, resourceType, resourceId)` 함수 추가 (21~27줄) | 27줄 |
| `src/app/api/v2/exports/[id]/download/route.ts` | `recordDownload` import (4줄) 및 다운로드 전 `recordDownload(client, 'data_export', exportId)` 호출 (71줄) | 75줄 |
| `src/app/api/v2/exports/company/[id]/download/route.ts` | `recordDownload` import (4줄) 및 다운로드 전 `recordDownload(client, 'company_export', exportId)` 호출 (65줄) | 103줄 |
| `tests/pg/pgr50_access_log_download.test.ts` | 신규 생성: 6개 시나리오 통합 테스트 | 164줄 (200줄 이하 준수) |
| `REPORT_PGR50_ALOG.md` | 완료 보고서 | 본 문서 |

## 2. 테스트 6개 최초 실패 및 구현 후 통과 기록

### (1) 초기 테스트 실행 (구현 전 TDD 검증)
- 실행 명령: `npx vitest run -c vitest.pg.config.mts tests/pg/pgr50_access_log_download.test.ts`
- 결과: **3 failed | 3 passed (총 6개)**
  - ❌ `반출 다운로드 1회는 DOWNLOAD 접속기록 1행을 남긴다`: AssertionError: expected +0 to be 1
  - ❌ `같은 반출을 두 번 내려받으면 DOWNLOAD 2행`: AssertionError: expected +0 to be 2
  - ❌ `회사 반출 다운로드도 DOWNLOAD 1행을 남긴다`: AssertionError: expected +0 to be 1
  - ✅ `없는 작업 다운로드(404)는 DOWNLOAD 행을 남기지 않는다`: 통과
  - ✅ `만료된 작업 다운로드(410)는 DOWNLOAD 행을 남기지 않는다`: 통과
  - ✅ `record_access 는 READ·LIST·DOWNLOAD 밖의 값을 여전히 거부한다`: 통과

### (2) 구현 후 테스트 실행
- 실행 명령: `npx vitest run -c vitest.pg.config.mts tests/pg/pgr50_access_log_download.test.ts`
- 결과: **Test Files 1 passed (1) | Tests 6 passed (6)** (100% 통과)

## 3. Verify 명령 실행 결과

실행 명령:
```bash
npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/pgr50_access_log_download.test.ts tests/pg/pgr41_access_log_write.test.ts tests/pg/pgr2c_export.test.ts tests/pg/w5_export_company.test.ts && node scripts/harness/line-guard.mjs && npm run lint
```

종료 코드: `0 (exit 0)`

출력 마지막 20줄:
```text
 RUN  v4.1.12 A:/lanes/pgr50-alog


 Test Files  4 passed (4)
      Tests  22 passed (22)
   Start at  16:08:11
   Duration  16.58s (transform 778ms, setup 0ms, import 2.11s, tests 13.54s, environment 0ms)

[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.

> my-db@1.0.0 lint
> node scripts/harness/lint-flat.mjs

[lint-flat] errors=0 warnings=220 max=220
```

## 4. 제약 사항 준수 검증
- [x] 0046, 0047 마이그레이션 수정 없음
- [x] 0048 마이그레이션 생성하지 않음 (0049로 생성)
- [x] access_log 테이블 스키마 및 CHECK 제약 변경 없음
- [x] 기존 시험 파일(pgr41, pgr2c, w5) 무수정 유지
- [x] recordDownload 호출에 try/catch 없음 (실패 시 다운로드 실패 보장)
- [x] 404, 409, 410 검사 이후 정상 반출 직전에 recordDownload 배치
- [x] 시험 단언 완화 및 skip/only 없음
- [x] 새 파일 및 수정 파일 모두 200줄 이하 (Line Guard 통과)
- [x] Git 커밋 및 push 수행하지 않음
