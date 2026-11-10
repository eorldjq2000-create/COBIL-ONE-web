# REPORT: PGR40-GU4F

## 1. 할 일 1 — 수정 전 실패 출력
```text
AssertionError: expected 'e7a6a3d5-4446-4578-8741-679a0a896727' to be 'bac612e9-66de-4444-96e3-34b19f210530' // Object.is equality
```
(Tests 1 failed | 3 passed (4))

## 2. 할 일 2 — 수정 후 관련 UI 시험 통과 건수
```text
Tests  4 passed (4)
```
명령: `npx vitest run -c vitest.ui.config.mts "src/app/[lang]/collaboration/__tests__/collaboration.ui.test.tsx"`

## 3. Verify 명령 실행 및 Exit Code
| 명령 | Exit Code | 결과 |
| --- | --- | --- |
| `npx tsc --noEmit` | 0 | PASS |
| `npx vitest run -c vitest.ui.config.mts "src/app/[lang]/collaboration/__tests__/collaboration.ui.test.tsx"` | 0 | PASS (4/4 passed) |
| `node scripts/harness/modal-portal-guard.mjs` | 0 | PASS (0 unportaled modal elements) |
| `node scripts/harness/view-inline-guard.mjs` | 0 | PASS (0 violations) |
| `node scripts/harness/line-guard.mjs` | 0 | PASS (0 files over 200 lines) |

## 4. 변경 파일 목록 (Only owns)
- `src/hooks/useCollaborationTasks.ts`
- `src/app/[lang]/collaboration/__tests__/collaboration.ui.test.tsx`
- `REPORT_PGR40-GU4F.md`
