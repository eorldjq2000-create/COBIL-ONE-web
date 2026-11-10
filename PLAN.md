---
intent: "PGR34-HU1 — 조사 보고서(ag-inv-hu/REPORT_AG-INV-HU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/app/[lang]/apply/[companyCode]/[jobId]/page.tsx"
  - "src/app/[lang]/apply/[companyCode]/[jobId]/ApplyForm.tsx"
  - "src/app/[lang]/apply/link/[token]/page.tsx"
  - "src/app/[lang]/apply/link/[token]/ApplyForm.tsx"
  - "src/app/[lang]/apply/link/[token]/useApplySubmission.ts"
  - "src/components/hr/__tests__/hrPublicApply.ui.test.tsx"
  - "tests/pg/w4_h_public_apply.test.ts"
  - "REPORT_PGR34-HU1.md"
owns_source: "클로드 확인(11-10) — 위 보고서의 묶음 절 owns 목록을 그대로 옮김(백틱 경로 추출). 통합 브랜치 da9e9ef3 기준."
verify: "npx tsc --noEmit && npx vitest run && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/line-guard.mjs"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 설계 문서는 읽지 마라.
**기능을 지우거나 항상 503 으로 바꾸거나 단언을 지우거나 느슨하게 하거나 시험 제한 시간을 늘려 통과시키는 것 금지(사장님 규칙). 가짜 fetch 가 요청 내용과 상관없이 성공을 주는 시험 금지 — 목은 경로·메서드·x-company-id 헤더가 맞을 때만 성공을 돌려준다. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 할 일 — 아래 절이 계약 본문이다(보고서에서 그대로 옮김)
1. 아래 "실패하는 시험 후보"를 먼저 쓰고 실패를 확인(원문을 REPORT 에).
2. 아래 목적대로 owns 안의 화면·훅·서버를 고쳐 시험을 통과시킨다. owns 밖 파일을 고쳐야 통과하는 경우 그 파일은 고치지 말고 REPORT 에 파일:줄과 이유.
3. 검증(포그라운드, Postgres 127.0.0.1:5432 확인 후): npx tsc --noEmit, npx vitest run, npx vitest run -c vitest.ui.config.mts, 서버 파일을 바꿨으면 npx vitest run -c vitest.pg.config.mts. 요약 줄 원문을 REPORT 최종 검증 절에.

### [H-U1] 공개 채용 및 입사 지원 화면 연결 계약 (5개 파일)
- **intent**: 공개 채용 공고 조회 및 익명 이력서 업로드/지원서 제출 화면을 v2 공개 채용 엔드포인트로 100% 전환
- **owns**:
  - `src/app/[lang]/apply/[companyCode]/[jobId]/page.tsx`
  - `src/app/[lang]/apply/[companyCode]/[jobId]/ApplyForm.tsx`
  - `src/app/[lang]/apply/link/[token]/page.tsx`
  - `src/app/[lang]/apply/link/[token]/ApplyForm.tsx`
  - `src/app/[lang]/apply/link/[token]/useApplySubmission.ts`
  - `src/components/hr/__tests__/hrPublicApply.ui.test.tsx` (신규 제안)
  - `tests/pg/w4_h_public_apply.test.ts` (신규 제안)
- **실패하는 시험 후보**:
  - 이름: `should load public job posting via /api/v2/recruiting/public/[token] and submit application with resume`
  - 단언:
    - `expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/api/v2/recruiting/public/test-token'), expect.anything())`
    - `expect(uploadIntentRes.status).toBe(200)` (POST `/api/v2/recruiting/public/test-token/upload-intent`)
    - `expect(submitRes.status).toBe(200)` (POST `/api/v2/recruiting/public/test-token/submit`)
    - `expect(submitRes.body.application_id).toBeDefined()`
- **서버가 "없음"이라 막히는 항목**:
  - `[companyCode]/[jobId]` 레거시 URL은 H-S의 토큰 해석 엔드포인트 배포 전까지 토큰 기반 페이지로 리다이렉트 처리 필요.


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/apply/[companyCode]/[jobId]` | `src/app/[lang]/apply/[companyCode]/[jobId]/ApplyForm.tsx` | Props 전달 (`questions`, `company_code`, `jobId`) | 대응 v2: **없음** (공개 토큰 기반 엔드포인트로 전환 필요) | 지원서 제출: 옛 `POST /api/apply` (`:46`) → 대응 v2: `POST /api/v2/recruiting/public/[token]/submit` (`src/app/api/v2/recruiting/public/[token]/submit/route.ts:5`) | 레거시의존 |
  | `[lang]/apply/link/[token]` | `src/app/[lang]/apply/link/[token]/ApplyForm.tsx` | 훅 호출 · `src/app/[lang]/apply/link/[token]/useApplySubmission.ts:50` | 공개 채용 정보: `GET /api/v2/recruiting/public/[token]` | 제출 위임 (`useApplySubmission.handleSubmit`) | 레거시의존 |
  | `[lang]/apply/link/[token]` | `src/app/[lang]/apply/link/[token]/useApplySubmission.ts` | 옛 API · `POST /api/apply/upload-url` (`src/app/[lang]/apply/link/[token]/useApplySubmission.ts:69`)<br>옛 API · `POST /api/apply` (`:115`) | 업로드 인텐트: `POST /api/v2/recruiting/public/[token]/upload-intent` (`src/app/api/v2/recruiting/public/[token]/upload-intent/route.ts:5`)<br>지원서 제출: `POST /api/v2/recruiting/public/[token]/submit` (`src/app/api/v2/recruiting/public/[token]/submit/route.ts:5`) | ① 이력서 업로드 URL 발급: 옛 `POST /api/apply/upload-url` → `POST /api/v2/recruiting/public/[token]/upload-intent`<br>② 지원서 최종 제출: 옛 `POST /api/apply` → `POST /api/v2/recruiting/public/[token]/submit` | 레거시의존 |
  | `apply/route.ts` | `useApplySubmission.ts:115` 호출; Firebase Firestore `Candidates`, `Applications` 문서 생성 | `POST /api/v2/recruiting/public/[token]/submit` (`src/app/api/v2/recruiting/public/[token]/submit/route.ts:5`) | **v2 엔드포인트 구현 완료** (토큰 기반 익명 제출 수용). 클라이언트 훅 호출 전환 필요. |
  | `apply/upload-url/route.ts` | `useApplySubmission.ts:69` 호출; Firebase Storage 업로드 서명 URL 발급 | `POST /api/v2/recruiting/public/[token]/upload-intent` (`src/app/api/v2/recruiting/public/[token]/upload-intent/route.ts:5`) | **v2 엔드포인트 구현 완료** (R2 기반 업로드 인텐트 발급). 클라이언트 훅 호출 전환 필요. |
