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
attempt: 1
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
