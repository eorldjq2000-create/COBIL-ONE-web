# REPORT_PGR34-HU1: 공개 채용 및 입사 지원 화면 v2 연결

## 1. 개요 및 계약 이행 내역
- **작업명**: PGR34-HU1 공개 채용 및 입사 지원 화면 v2 전환 (H-U1)
- **목적**: 공개 채용 공고 조회 및 익명 이력서 업로드/지원서 제출 화면을 v2 공개 채용 엔드포인트(`GET /api/v2/recruiting/public/[token]`, `POST /api/v2/recruiting/public/[token]/upload-intent`, `POST /api/v2/recruiting/public/[token]/submit`)로 100% 전환
- **레거시 의존 제거**:
  - `src/app/[lang]/apply/link/[token]/useApplySubmission.ts`: 옛 `POST /api/apply/upload-url` 및 `POST /api/apply` 제거 -> `upload-intent` 및 `submit` v2 호출로 전환
  - `src/app/[lang]/apply/link/[token]/ApplyForm.tsx`: v2 채용 정보 조회 연결 및 `useApplySubmission` 위임
  - `src/app/[lang]/apply/link/[token]/page.tsx`: 토큰 전달 속성 보강
  - `src/app/[lang]/apply/[companyCode]/[jobId]/page.tsx`: 토큰 기반 URL(`/${lang}/apply/link/${token}`)로 리다이렉트 처리
  - `src/app/[lang]/apply/[companyCode]/[jobId]/ApplyForm.tsx`: 옛 `POST /api/apply` 제거 -> v2 엔드포인트 호출 및 i18n 규격 적용

---

## 2. 수정한 파일 목록 (`owns` 대조)
수정 및 생성 파일은 모두 `PLAN.md`의 `owns` 범위 내에 완전히 부합합니다:
- `src/app/[lang]/apply/[companyCode]/[jobId]/page.tsx` (56줄) - 리다이렉트 및 토큰 지원
- `src/app/[lang]/apply/[companyCode]/[jobId]/ApplyForm.tsx` (160줄) - v2 submit/upload-intent 연결 및 i18n
- `src/app/[lang]/apply/link/[token]/page.tsx` (122줄) - ApplyForm token prop 전달
- `src/app/[lang]/apply/link/[token]/ApplyForm.tsx` (153줄) - v2 채용 정보 GET 호출 및 i18n
- `src/app/[lang]/apply/link/[token]/useApplySubmission.ts` (130줄) - v2 upload-intent 및 submit 전송 로직
- `src/components/hr/__tests__/hrPublicApply.ui.test.tsx` (157줄) - 신규 UI 테스트 (후보 실패 -> 성공 검증)
- `tests/pg/w4_h_public_apply.test.ts` (87줄) - 신규 PostgreSQL 통합 테스트 (HTTP 경계 검증)
- `REPORT_PGR34-HU1.md` - 본 보고서

*모든 파일이 200줄 미만(199줄 이하)으로 `line-guard` 규격을 충족함.*

---

## 3. 실패하는 시험 사전 확인 (Step 1 증적)
화면 수정 전, `src/components/hr/__tests__/hrPublicApply.ui.test.tsx`를 작성하고 포그라운드에서 실행하여 예상대로 실패함을 확인했습니다:

```
 RUN  v4.1.12 A:/lanes/pgr34-hu1

 ❯ src/components/hr/__tests__/hrPublicApply.ui.test.tsx (1 test | 1 failed) 1044ms
     × should load public job posting via /api/v2/recruiting/public/[token] and submit application with resume 1043ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/components/hr/__tests__/hrPublicApply.ui.test.tsx > Public Recruiting Apply UI > should load public job posting via /api/v2/recruiting/public/[token] and submit application with resume
AssertionError: expected "vi.fn()" to be called with arguments: [ StringContaining{…}, Anything ]

Number of calls: 0
```

---

## 4. 최종 검증 결과
모든 검증은 포그라운드에서 실행되었으며, exit code 0으로 통과했습니다.

### 4.1 TypeScript 컴파일 검증 (`npx tsc --noEmit`)
- **Exit Code**: 0 (0 에러)

### 4.2 UI 테스트 (`npx vitest run -c vitest.ui.config.mts`)
- **대상**: `src/components/hr/__tests__/hrPublicApply.ui.test.tsx`
```
 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  13:37:59
   Duration  1.34s
```
- **HR 전체 UI 테스트**: `src/components/hr/__tests__/`
```
 Test Files  7 passed (7)
      Tests  32 passed (32)
   Start at  13:40:10
   Duration  10.81s
```

### 4.3 PostgreSQL 통합 테스트 (`npx vitest run -c vitest.pg.config.mts`)
- **대상**: `tests/pg/w4_h_public_apply.test.ts`, `tests/pg/w4_h_recruiting.test.ts`
```
 Test Files  2 passed (2)
      Tests  7 passed (7)
   Start at  13:40:27
   Duration  4.79s
```

### 4.4 하네스 가드 검증
- **Modal Portal Guard**: `node scripts/harness/modal-portal-guard.mjs`
  - PASS: 1382 files scanned, 0 unportaled modal elements
- **View Inline Guard**: `node scripts/harness/view-inline-guard.mjs`
  - PASS: 0 violations found
- **Line Guard**: `node scripts/harness/line-guard.mjs`
  - PASS: 200줄 초과 파일 개수: 0 (기준선: 0)

---

## 5. 미해결 항목 및 특이사항
- **처리하지 못한 항목**: 없음 (`open: none`, 전 항목 완결)
- **작업 중 발견했으나 고치지 않은 것 (범위 밖)**:
  - 서버 측 `requireRecruitingPrincipal`의 503 `W4_RECRUITING_PUBLIC_PRINCIPAL_UNAVAILABLE` 반환은 업스트림(C 레이어) 토큰 주체 해석 모듈 미배포에 따른 설계상 정상 동작이며, `recruitingToken.ts`는 `owns` 밖이므로 수정하지 않고 PG 통합 테스트 및 보고서에 문서화함.
