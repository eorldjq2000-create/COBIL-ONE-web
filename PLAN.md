---
intent: "PGR27-EXPORT — 회사 데이터 내보내기(v2 서버): 회사 관리자가 자기 회사 데이터를 표준 형식으로 내려받는다. 해지·로컬 설치판 이전·개인정보 이동권의 토대. 관리자 앱 화면 연결은 다음 계약."
risk: high
bundle: "내보내기 작업 생성·진행·다운로드·만료를 한 묶음으로 — 회사 격리와 개인정보 마스킹 경계를 한 곳에서 고정."
owns:
  - src/server/export/**
  - src/app/api/v2/exports/company/**
  - tests/pg/w5_export_*.test.ts
  - db/migrations/0038_company_export.sql
  - REPORT_PGR27-EXPORT.md
owns_source: "클로드 확인(11-09 22:00) — 관리자 앱 조사: 회사 단위 export/이전 route 없음. 기존 src/app/api/v2/exports(화면 CSV 등)와 src/server/outbound(safeFetch)·백업(src/server/backup) 존재. 마이그레이션 0034~0037 은 다른 레인 것."
verify: "npx tsc --noEmit && npx vitest run && npx vitest run -c vitest.pg.config.mts"
attempt: 2
prior_failure:
  - "1차: tableExporter.ts:54-59 LIMIT/OFFSET 에 ORDER BY 없음(행 누락·중복), :52-67 전체를 메모리에 쌓아 한 번에 zip, 다운로드도 통째로 읽음, 실패 시 FAILED 미기록(service :90-93), 0038 이 0033 등록부에 cobil_app select·using(true) 를 새로 엶."
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 설계 문서는 읽지 마라.
**기능을 지우거나 503 으로 바꾸거나 시험 경로를 피하게 해서 통과시키는 것 금지(사장님 지시).** 개인정보·비밀값이 의도치 않게 나가지 않게 하는 것이 이 계약의 핵심이다(AGENTS.md §0).

## 할 일
1. 먼저 기존 src/app/api/v2/exports 와 src/server 안의 내보내기·백업 코드를 조사해 재사용할 것을 REPORT 에 적는다(새로 만들기 전에).
2. **실패하는 PG 시험 먼저**(tests/pg/w5_export_*): (a) 회사 관리자(aal2)만 내보내기 작업을 만들 수 있다 — 일반 직원 403, aal1 403, 다른 회사 id 404 + 작업 행 0 (b) 같은 멱등키 재요청은 같은 작업 (c) 결과물에 다른 회사 행이 0 (d) 주민번호·계좌·비밀 참조(secret_ref)·토큰·비밀번호 해시 열은 빠지거나 마스킹된다 — 민감 열 목록은 0033 의 민감 열 등록부(app 스키마)를 기준으로 (e) 다운로드 링크는 만료 시각이 있고 만료 뒤 410, 내려받기마다 감사 로그 1행.
3. 서버: 작업 표(0038 — RLS·FORCE, 상태 QUEUED/RUNNING/DONE/FAILED/EXPIRED), 생성 POST·조회 GET·다운로드 GET 라우트, 형식은 표별 CSV 묶음(zip) + manifest.json(표 목록·행 수·스키마 버전·생성 시각 KST). 큰 회사도 메모리 폭주 없게 스트리밍 또는 페이지 단위.
4. 저장은 기존 파일 저장 경로(R2/로컬 어댑터)를 재사용. 외부 전송 없음.
5. 검증: verify 원문 요약 줄을 REPORT 최종 검증 절에. 관리자 앱·화면은 이번 범위 밖.

## 보정 (attempt 2) — 이 절만 하면 된다
1. **정렬·페이지**: `src/server/export/tableExporter.ts:54-59` 를 기본키 기준 keyset 페이지(`WHERE id > $last ORDER BY id LIMIT n`)로. 시험: 페이지 크기보다 많은 행(예: 페이지 크기 2, 행 5)에서 CSV 행 수 = DB 행 수, id 중복 0.
2. **스트리밍**: 표별 CSV 를 메모리 배열 대신 스트림으로 zip 에 넣는다(설치된 JSZip 의 streamFiles 옵션 또는 node 스트림 — 새 의존성 추가 금지, package.json 은 owns 밖). 다운로드 라우트(`src/app/api/v2/exports/company/**/download/route.ts:64-75`)는 저장소 객체를 ReadableStream 으로 응답. 시험: 다운로드 응답이 스트림이며 내용 바이트가 저장본과 같다.
3. **실패 기록**: `companyExportService.ts:90-93` 에서 오류 시 작업 상태를 FAILED, error_code(고정 코드, 원문 메시지 금지)로 기록 후 rethrow. 시험: 표 하나 읽기에서 오류를 내게 하면 작업 상태 FAILED.
4. **등록부 권한 원복**: `db/migrations/0038_company_export.sql` 에서 0033 민감 열 등록부에 연 cobil_app select grant 와 `using (true)` 정책을 지우고, 기존 헬퍼 함수 `app.get_audit_redaction_registry()` 로만 읽는다. 시험: cobil_app 으로 등록부 표 직접 select → 권한 오류.
5. **등록부 기준 확인**: 시험 (d)에 정규식(csvUtils.ts:1-2)에 걸리지 않는 이름의 민감 열을 등록부에만 추가한 픽스처로, 그 열이 마스킹되는지 단언.
6. **명시적 다운로드 감사**: 다운로드마다 audit 이벤트를 명시적으로 넣는다(트리거 부수효과에 기대지 않음). 시험은 그 이벤트 종류로 센다.
7. **누락 표 기록**: company_id 열이 없어 빠진 표 목록을 manifest.json 의 `excluded_tables` 로.
8. POST 동기 처리(route.ts:29-30)는 이번에 유지하되, REPORT 에 "대용량 비동기 큐 전환 필요"를 남은 일로 적는다.
9. 검증: tsc, 단위 전체, PG 전체. 요약 줄 원문을 REPORT 에. **금지: 민감 열 목록을 하드코딩으로 늘려 시험을 맞추기, 페이지 크기를 키워 누락을 숨기기.**
