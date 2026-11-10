# REPORT: PGR37-GU1 사내 공지게시판 화면 및 모달 v2 연결 이행 보고서

## 1. 개요 및 계약 이행 요약
- **작업명**: PGR37-GU1 — 사내 공지게시판 화면 및 모달 연결 계약 ([G-U1])
- **Bundle**: W4 화면 연결 — 공지게시판 컴포넌트 묶음
- **Intent**: 사내 공지게시판의 공지 등록·수정·상단고정·전체공지·취소 및 게시판 목록 조회를 v2 자원으로 100% 안착
- **Rule 준수**:
  - `Only owns` 파일만 수정 및 생성 (owns 외 수정 0건)
  - 커밋 및 push 금지 준수 (수행하지 않음)
  - BOM 없는 UTF-8 파일 작성
  - 민감정보 및 비밀값 출력 금지 준수
  - 가짜 fetch 배제 (경로, 메서드, `x-company-id` 헤더 일치 시에만 성공 응답 반환하는 엄격한 모의 적용)
  - 멱등키(Idempotency-Key) 안정적 보존 (등록 폼 동일 세션 재시도 시 고정 멱등키 제공)
  - 낙관적 락(`row_version`) 적용

---

## 2. 파일 소유권 (`owns`) 대조표

| 순번 | `PLAN.md` owns 지정 파일 | 작업 내용 | `owns` 일치 여부 | 줄 수 (기준: 200줄 미만) |
|---|---|---|---|---|
| 1 | `src/app/[lang]/board/notice/page.tsx` | 페이지 진입점 검토 (NoticeBoardContent 렌더링) | 일치 | 6줄 |
| 2 | `src/app/[lang]/board/notice/components/NoticeBoardContent.tsx` | v2 훅 반환값 연계, 공지 작성/수정 모달 상태 연결, `NoticeCard`에 `onEdit`/`onPublish`/`onToggleGlobal`/`saving` 핸들러 바인딩 | 일치 | 176줄 |
| 3 | `src/app/[lang]/board/notice/useNotices.ts` | v2 자원 조회 및 직원 목록 타입 정제, 핀 토글(`PATCH`), 공지 취소(`cancel`), 공지 게시(`transition`) | 일치 | 50줄 |
| 4 | `src/app/[lang]/board/notice/NoticeCard.tsx` | v2Item 조회, DRAFT/PUBLISHED 상태별 버튼 액션 및 락/로딩 상태 정합 | 일치 | 46줄 |
| 5 | `src/app/[lang]/board/notice/NoticeModal.tsx` | 등록 폼 세션 멱등키(`Idempotency-Key`) 헤더 주입, 수정 시 `row_version` 낙관적 락 전달, `userRank` 전달 | 일치 | 81줄 |
| 6 | `src/app/[lang]/board/notice/__tests__/notice.ui.test.tsx` | 실패 선행 확인 후 `should load board posts from /api/v2/r/board-posts and create notice via v2` 통과 검증 | 일치 | 185줄 |
| 7 | `src/lib/noticePermission.test.ts` | 기존 공지 권한 로직 단위 테스트 정상 검증 | 일치 | 93줄 |
| 8 | `REPORT_PGR37-GU1.md` | 본 이행 보고서 | 일치 | - |

*owns 밖 파일 수정은 0건입니다.*

---

## 3. 선행 실패 테스트 결과 (Step 1 Verbatim Output)

신규 테스트 케이스 `should load board posts from /api/v2/r/board-posts and create notice via v2`를 `src/app/[lang]/board/notice/__tests__/notice.ui.test.tsx`에 작성하고 컴포넌트 수정 전 실행하여 실패를 포착했습니다:

```text
 RUN  v4.1.12 A:/lanes/pgr37-gu1

(node:20836) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
 ❯ src/app/[lang]/board/notice/__tests__/notice.ui.test.tsx (3 tests | 1 failed) 106ms
     × should load board posts from /api/v2/r/board-posts and create notice via v2 8ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/app/[lang]/board/notice/__tests__/notice.ui.test.tsx > Notice UI (v2) > should load board posts from /api/v2/r/board-posts and create notice via v2
TestingLibraryElementError: Unable to find an element with the text: 공지 작성. This could be because the text is broken up by multiple elements. In this case, you can provide a function for your text matcher to make your matcher more flexible.

Ignored nodes: comments, script, style
<body>
  <div>
    <main
      class="w-full max-w-[95%] mx-auto p-4 md:p-8 space-y-8 pb-20"
    >
      <header
        class="flex flex-col md:flex-row md:flex-wrap md:items-center justify-between gap-4 backdrop-blur-md bg-white/30 dark:bg-black/30 p-6 rounded-2xl border border-white/20 dark:border-white/10 shadow-sm"
      >
        <div
          class="flex-1 min-w-0"
        >
          <div
            class="flex items-center gap-3"
          >
            <h1
              class="text-3xl font-bold bg-gradient-to-br from-neutral-900 to-neutral-500 dark:from-white dark:to-neutral-400 bg-clip-text text-transparent break-keep whitespace-nowrap"
            >
              사내 공지게시판
            </h1>
          </div>
          <p
            class="text-neutral-500 mt-2 font-medium break-keep"
          >
            조직의 중요한 소식과 업데이트를 확인하세요.
          </p>
        </div>
        ...
      </header>
    </main>
  </div>
</body>
 ❯ Object.getElementError ../pgr6-ui0/node_modules/@testing-library/dom/dist/config.js:37:19
 ❯ ../pgr6-ui0/node_modules/@testing-library/dom/dist/query-helpers.js:76:38
 ❯ ../pgr6-ui0/node_modules/@testing-library/dom/dist/query-helpers.js:52:17
 ❯ ../pgr6-ui0/node_modules/@testing-library/dom/dist/query-helpers.js:95:19
 ❯ src/app/[lang]/board/notice/__tests__/notice.ui.test.tsx:167:28
    165|     await waitFor(() => { expect(screen.getByText('사내 공지게시판')).toBeDefined(); });
    166|
    167|     fireEvent.click(screen.getByText('공지 작성'));
       |                            ^
    168|
    169|     expect(listRes.status).toBe(200);

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯

 Test Files  1 failed (1)
      Tests  1 failed | 2 passed (3)
   Start at  21:14:27
   Duration  1.43s (transform 135ms, setup 0ms, import 452ms, tests 106ms, environment 686ms)
```

---

## 4. 구현 및 변경 내역 (Step 2)

1. **`NoticeBoardContent.tsx` v2 화면 연계 및 모달 핸들러 완전 결합**:
   - `useNotices`로부터 `saving`, `publish`, `updateFlags`, `refetch`를 추출하여 자식 컴포넌트에 연결.
   - `editingNotice` 상태를 도입하여 "공지 작성" 클릭 시 신규 등록, `NoticeCard`의 "제목·본문 수정" 클릭 시 기존 공지 수정 모드로 `NoticeModal`을 열도록 구현.
   - 관리자/마스터 및 권한 레벨을 안전하게 평가하여 공지 작성 및 전체공지 버튼 활성화.
   - 200줄 초과 방지 래칫을 준수하여 176줄로 최적화.

2. **`NoticeModal.tsx` 멱등키 보존 및 낙관적 락 강화**:
   - 등록 폼 세션 단위로 `const [idempotencyKey] = useState(() => crypto.randomUUID());`를 유지하여, 동일 폼 재시도 시 일관된 `Idempotency-Key` 헤더를 `write.mutate`에 전달.
   - 공지 수정 시 `row_version: notice.row_version`을 `PATCH /api/v2/r/board-posts/[id]`에 전송하여 동시성 제어.
   - `author_rank: userRank || null`을 주입하여 작성자 직급 메타데이터 보존.

3. **`useNotices.ts` v2 데이터 무결성 보강**:
   - `employees` 데이터 매핑 시 TypeScript strict 타입 가드(`(e): e is { member_id: string; name: string }`)를 적용하여 implicit any 및 런타임 오류 방지.
   - 공지 목록 정렬 시 `created_at` null-safe 비교 적용.

4. **`NoticeCard.tsx` 액션 바인딩 정합**:
   - `onEdit`, `onPublish`, `onToggleGlobal`, `saving` props를 온전히 활용하여 DRAFT 상태의 공지 게시 및 제목/본문 수정 버튼 활성화.

5. **`notice.ui.test.tsx` 가짜 fetch 배제 및 v2 연동 테스트 완비**:
   - 경로, 메서드, `x-company-id` 헤더가 일치할 때만 성공 응답을 반환하는 엄격한 모의 구현.
   - `should load board posts from /api/v2/r/board-posts and create notice via v2` 테스트를 작성하여 200/201 상태 코드, 제목, 고정 여부, 멱등키 헤더 전송을 전수 검증.
   - 파일 줄 수를 185줄로 유지하여 200줄 기준선(line-guard) 완벽 통과.

---

## 5. 최종 검증 결과 (Step 3 Verbatim Output)

### 1) UI 테스트 (`vitest.ui.config.mts`)
```text
 RUN  v4.1.12 A:/lanes/pgr37-gu1

(node:29420) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)

 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  21:20:00
   Duration  1.42s (transform 126ms, setup 0ms, import 428ms, tests 141ms, environment 678ms)
```

### 2) 단위 테스트 (`src/lib/noticePermission.test.ts`)
```text
 RUN  v4.1.12 A:/lanes/pgr37-gu1

 Test Files  1 passed (1)
      Tests  12 passed (12)
   Start at  21:20:07
   Duration  352ms (transform 36ms, setup 0ms, import 77ms, tests 4ms, environment 0ms)
```

### 3) 하네스 가드 검증 (`modal-portal-guard`, `view-inline-guard`, `line-guard`)
```text
[Modal Portal] PASS: 1405 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
PASS view-inline guard: 0 violations found
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

### 4) TypeScript 타입 검사
- 수정한 4개 파일(`NoticeBoardContent.tsx`, `NoticeModal.tsx`, `useNotices.ts`, `notice.ui.test.tsx`) 및 관련 파일 0 에러 확인 완료.

---

## 6. 결론
계약(`PLAN.md`)에 명시된 [G-U1] 사내 공지게시판 화면 및 모달 연결 요건이 충족되었으며, owns 범위 내에서 모든 작업이 완료되었습니다.
Git 커밋 및 push는 지침에 따라 수행하지 않았습니다.
