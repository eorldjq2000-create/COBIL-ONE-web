---
intent: "PGR37-GU2 — 조사 보고서(ag-inv-gu/REPORT_AG-INV-GU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/app/[lang]/collaboration/documents/page.tsx"
  - "src/components/docs/DocLibraryMain.tsx"
  - "src/components/docs/useDocLibrary.ts"
  - "src/components/docs/DocFolderTree.tsx"
  - "src/components/docs/DocList.tsx"
  - "src/components/docs/DocNewFolderModal.tsx"
  - "src/components/docs/DocCreateModal.tsx"
  - "src/components/docs/DocEditModal.tsx"
  - "src/components/docs/DocVersionModal.tsx"
  - "src/components/docs/DocModals.tsx"
  - "src/components/docs/__tests__/docs.ui.test.tsx"
  - "src/components/docs/docUi.test.ts"
  - "tests/pg/w4_g_documents.test.ts"
  - "REPORT_PGR37-GU2.md"
owns_source: "클로드 확인(11-10) — 위 보고서의 묶음 절 owns 목록을 그대로 옮김(백틱 경로 추출). 통합 브랜치 da9e9ef3 기준."
verify: "npx tsc --noEmit && npx vitest run && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/line-guard.mjs"
attempt: 2
prior_failure:
  - "1회차는 계약의 시험 후보가 버전 생성 응답을 200 으로 기대했는데 서버(src/app/api/v2/groupware/documents/[id]/versions/route.ts:10 successStatus 201)가 생성이라 201 을 돌려줘 멈췄다 — 클로드가 확인: 201 이 맞고 시험 기대가 틀렸다"
open:
  - none
---

## 2회차 할 일(이것만 한다 — 화면 변경은 1회차 작업 트리에 이미 있다, 지우지 마라)
1. tests/pg/w4_g_documents.test.ts:167 의 `expect(versionRes.status).toBe(200)` 을 `toBe(201)` 로 바꾼다(생성 응답 — 클로드 확정). 다른 단언은 그대로.
2. 그 파일을 다시 돌린다(`npx vitest run -c vitest.pg.config.mts tests/pg/w4_g_documents.test.ts`). 다음 단언 `version_no` 가 실패하면 고치지 말고 실제 값과 파일:줄을 REPORT 에 적고 멈춘다.
3. 통과하면 verify 전체를 포그라운드로 돌려 요약 줄을 REPORT 에 덧붙인다.

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 설계 문서는 읽지 마라.
**기능을 지우거나 항상 503 으로 바꾸거나 단언을 지우거나 느슨하게 하거나 시험 제한 시간을 늘려 통과시키는 것 금지(사장님 규칙). 가짜 fetch 가 요청 내용과 상관없이 성공을 주는 시험 금지 — 목은 경로·메서드·x-company-id 헤더가 맞을 때만 성공을 돌려준다. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 할 일 — 아래 절이 계약 본문이다(보고서에서 그대로 옮김)
1. 아래 "실패하는 시험 후보"를 먼저 쓰고 실패를 확인(원문을 REPORT 에).
2. 아래 목적대로 owns 안의 화면·훅·서버를 고쳐 시험을 통과시킨다. owns 밖 파일을 고쳐야 통과하는 경우 그 파일은 고치지 말고 REPORT 에 파일:줄과 이유.
3. 검증(포그라운드, Postgres 127.0.0.1:5432 확인 후): npx tsc --noEmit, npx vitest run, npx vitest run -c vitest.ui.config.mts, 서버 파일을 바꿨으면 npx vitest run -c vitest.pg.config.mts. 요약 줄 원문을 REPORT 최종 검증 절에.

### [G-U2] 사내 문서함 및 버전 관리 연결 계약 (10개 파일)
- **intent**: 폴더 계층 구조 탐색, 문서 등록/수정/보관/취소 및 전자문서 버전 조회를 v2 자원으로 100% 안착
- **owns**:
  - `src/app/[lang]/collaboration/documents/page.tsx`
  - `src/components/docs/DocLibraryMain.tsx`
  - `src/components/docs/useDocLibrary.ts`
  - `src/components/docs/DocFolderTree.tsx`
  - `src/components/docs/DocList.tsx`
  - `src/components/docs/DocNewFolderModal.tsx`
  - `src/components/docs/DocCreateModal.tsx`
  - `src/components/docs/DocEditModal.tsx`
  - `src/components/docs/DocVersionModal.tsx`
  - `src/components/docs/DocModals.tsx`
  - `src/components/docs/__tests__/docs.ui.test.tsx`
  - `src/components/docs/docUi.test.ts`
  - `tests/pg/w4_g_documents.test.ts`
- **실패하는 시험 후보**:
  - 이름: `should create folder, create document, and upload version via /api/v2/groupware/documents/[id]/versions`
  - 단언:
    - `expect(folderRes.status).toBe(201)` (POST `/api/v2/r/doc-folders`)
    - `expect(docRes.status).toBe(201)` (POST `/api/v2/r/doc-documents`)
    - `expect(versionRes.status).toBe(200)` (POST `/api/v2/groupware/documents/${docId}/versions`)
    - `expect(versionRes.body.version_no).toBe(2)`
- **서버가 "없음"이라 막히는 항목**:
  - 회사별 스토리지 총 사용량(쿼터) 집계 v2 엔드포인트 부재.
  - 파일 업로드 intent(`POST /api/v2/files/upload-intent`) 및 complete 연계가 UI에서 "준비 중" 버튼으로 비활성화되어 있음.
- **이 화면에 있는 쓰기 버튼과 지금 멱등키 처리**:
  - 폴더 생성 버튼 (`DocNewFolderModal.tsx:41`): `POST /api/v2/r/doc-folders` (`client.ts:29` randomUUID).
  - 문서 등록 버튼 (`DocCreateModal.tsx:37`): `POST /api/v2/r/doc-documents` (`client.ts:29` randomUUID).
  - 문서 수정 버튼 (`DocEditModal.tsx:32`): `PATCH /api/v2/r/doc-documents/[id]` (`row_version` 낙관적 락, `DocEditModal.tsx:24`).
  - 보관 상태 전이 버튼 (`DocList.tsx:25`): `POST /api/v2/r/doc-documents/[id]/transition` (`useDocLibrary.ts:29`).
  - 문서 취소 버튼 (`DocList.tsx:26`): `POST /api/v2/r/doc-documents/[id]/cancel` (`useDocLibrary.ts:37`).
  - 준비 중 비활성 버튼: 파일 올리기 (`DocLibraryMain.tsx:21`), 문서 연결 (`:22`), 새 버전 (`DocVersionModal.tsx:23`), 내려받기 (`:24`).
- **이 화면이 쓰는 기존 시험 파일 목록**:
  - `src/components/docs/__tests__/docs.ui.test.tsx`
  - `src/components/docs/docUi.test.ts`
  - `tests/pg/w4_g_documents.test.ts`


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 시험 안에서 ALTER TABLE·CREATE·DROP 로 표 구조를 바꿔 통과시키는 것, 등록부·전수 시험에서 검사 대상을 필터로 빼는 것, v2 요청이 실패하면 옛 경로(/api/... v1·Firestore)로 조용히 넘어가는 대체 동작.
- v2 로 바꾼 쓰기 요청의 멱등키를 클릭마다 새로 만드는 것(같은 작업의 재시도는 같은 Idempotency-Key — v2Fetch 에 headers 로 넘긴다). useEffect·useCallback 의존성에 번역 함수 t 나 appUser 객체를 통째로 넣는 것(값으로 좁힌다).
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/collaboration/documents` | `src/components/docs/DocLibraryMain.tsx` | 훅 호출 · `useDocLibrary` (`src/components/docs/DocLibraryMain.tsx:13`) | 범용: `/api/v2/r/doc-folders`, `/api/v2/r/doc-documents` | 폴더/문서 모달 호출, 보관/취소 위임 | 완료(v2 연결) |
  | `[lang]/collaboration/documents` | `src/components/docs/useDocLibrary.ts` | v2 훅 호출 · `useV2List('doc-folders')` (`src/components/docs/useDocLibrary.ts:18`), `useV2List('doc-documents')` (`:19`), `useV2Realtime` (`:24`), `useV2Mutation` (`:22`) | 폴더: `/api/v2/r/doc-folders`<br>문서: `/api/v2/r/doc-documents` | ① 보관 전이: `POST /api/v2/r/doc-documents/[id]/transition` (`:29`)<br>② 문서 취소: `POST /api/v2/r/doc-documents/[id]/cancel` (`:37`) | **완료 (v2 단독)** |
  | `[lang]/collaboration/documents` | `src/components/docs/DocNewFolderModal.tsx` | v2 훅 호출 · `useV2Mutation('doc-folders')` (`src/components/docs/DocNewFolderModal.tsx:18`) | 범용: `/api/v2/r/doc-folders` | 폴더 생성: `POST /api/v2/r/doc-folders` (`:30`) | **완료 (v2 단독)** |
  | `[lang]/collaboration/documents` | `src/components/docs/DocCreateModal.tsx` | v2 훅 호출 · `useV2Mutation('doc-documents')` (`src/components/docs/DocCreateModal.tsx:16`) | 범용: `/api/v2/r/doc-documents` | 문서 등록: `POST /api/v2/r/doc-documents` (`:27`) | **완료 (v2 단독)** |
  | `[lang]/collaboration/documents` | `src/components/docs/DocEditModal.tsx` | v2 훅 호출 · `useV2Mutation('doc-documents')` (`src/components/docs/DocEditModal.tsx:15`) | 범용: `/api/v2/r/doc-documents` | 문서 수정: `PATCH /api/v2/r/doc-documents/[id]` (`:24`) | **완료 (v2 단독)** |
  | `[lang]/collaboration/documents` | `src/components/docs/DocVersionModal.tsx` | v2 훅 호출 · `useV2List('doc-versions')` (`src/components/docs/DocVersionModal.tsx:13`) | 버전 조회: `/api/v2/r/doc-versions` (**readOnly**)<br>버전 등록: `POST /api/v2/groupware/documents/[id]/versions` | UI 버튼 비활성화 (`{t('새 버전')} · {t('준비 중')}`, `:23`) | **부분 (조회 완료, 업로드 미연결)** |
  | `[lang]/collaboration/documents` | `src/components/docs/DocModals.tsx` | 모달 라우팅 래퍼 (`DocModals.tsx:14`) | N/A | 모달 액션 위임 | 완료(UI 컴포넌트) |
