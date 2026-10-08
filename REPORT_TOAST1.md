# REPORT_TOAST1: react-hot-toast -> sonner 일원화 (15곳 알림 복구)

## 1. 개요 및 변경 목적
- 앱 최상위(`src/app/layout.tsx`)에는 sonner Toaster만 마운트되어 있어, 기존에 `react-hot-toast`를 사용하던 15개 파일의 알림(전표 확정, 일괄 확정, 부가세 연동, 감사 로그, 법인카드, 예산 통제, 자금 흐름 등)이 화면에 표시되지 않던 결함을 해결.
- 15개 소스 파일 및 1개 테스트 파일의 import/mock을 sonner로 교체하고, 재발 방지를 위한 정적 가드 테스트(`src/lib/toastLibraryGuard.test.ts`)를 추가.

## 2. 파일별 변경 상세 (owns 대조 18개 항목)

1. `src/app/[lang]/finance/journal-entries/components/JournalBulkConfirmButton.tsx`:
   - `import toast from 'react-hot-toast';` -> `import { toast } from 'sonner';`
   - 추가/제거 옵션 없음.
2. `src/app/[lang]/finance/vat/components/VatConfigCard.tsx`:
   - `import toast from 'react-hot-toast';` -> `import { toast } from 'sonner';`
   - 추가/제거 옵션 없음.
3. `src/app/[lang]/finance/vat/components/VatContent.tsx`:
   - `import toast from 'react-hot-toast';` -> `import { toast } from 'sonner';`
   - 추가/제거 옵션 없음 (200줄 유지).
4. `src/app/[lang]/settings/audit-logs/components/AuditLogsContent.tsx`:
   - `import toast from 'react-hot-toast'` -> `import { toast } from 'sonner'`
   - 추가/제거 옵션 없음 (세미콜론 없는 기존 코드 스타일 유지).
5. `src/components/dashboard/LocalAiToggle.tsx`:
   - `import toast from "react-hot-toast";` -> `import { toast } from "sonner";`
   - 추가/제거 옵션 없음.
6. `src/components/finance/ManualCardModal.tsx`:
   - `import { toast } from 'react-hot-toast';` -> `import { toast } from 'sonner';`
   - `{ id: 'card-save-toast' }` 유지 (sonner 동일 지원).
7. `src/components/finance/journal/JournalTemplateMenu.tsx`:
   - `import toast from 'react-hot-toast';` -> `import { toast } from 'sonner';`
   - 추가/제거 옵션 없음.
8. `src/hooks/finance/journal/useJournalApi.ts`:
   - `import toast from 'react-hot-toast';` -> `import { toast } from 'sonner';`
   - `{ id: "finance-upload" }`, `toast.dismiss(...)` 유지 (sonner 동일 지원).
9. `src/hooks/finance/journal/useJournalOcr.ts`:
   - `import toast from 'react-hot-toast';` -> `import { toast } from 'sonner';`
   - `loadingToast` id 기반 toast update 유지 (sonner 동일 지원).
10. `src/hooks/useAgingChart.ts`:
    - `import { toast } from "react-hot-toast";` -> `import { toast } from "sonner";`
    - 추가/제거 옵션 없음.
11. `src/hooks/useBudgetControl.ts`:
    - `import toast from 'react-hot-toast';` -> `import { toast } from 'sonner';`
    - 추가/제거 옵션 없음.
12. `src/hooks/useCollaborationTasks.ts`:
    - `import { toast } from "react-hot-toast";` -> `import { toast } from "sonner";`
    - 추가/제거 옵션 없음.
13. `src/hooks/useEquipments.ts`:
    - `import toast from 'react-hot-toast'` -> `import { toast } from 'sonner'`
    - `toast` 참조 유지.
14. `src/hooks/useEquipments.scope.test.ts`:
    - `vi.mock('react-hot-toast', ...)` -> `vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))` 로 교체 (단언 유지).
15. `src/hooks/useTaxFinance.tsx`:
    - `import { toast } from "react-hot-toast";` -> `import { toast } from "sonner";`
    - `:126` `toast(문구, { icon: '⚠️' })` -> `toast.warning(문구)`
    - `:131-144` 렌더 함수 -> `toast.error(..., { duration: 5000, action: { label: t('법인카드 수동 등록하기'), onClick: () => handleOpenCardManual() } })`
16. `src/hooks/useTreasuryFlows.ts`:
    - `import { toast } from "react-hot-toast";` -> `import { toast } from "sonner";`
    - 추가/제거 옵션 없음.
17. `src/lib/toastLibraryGuard.test.ts`:
    - 신규 작성: `src/` 전체 `.ts/.tsx` 재귀 스캔 후 `/from\s+['"]react-hot-toast['"]/` 탐지 시 실패 단언 (회귀 방지).
18. `REPORT_TOAST1.md`:
    - 본 보고서 작성.

## 3. git grep 검증 결과
`git grep --untracked -n "react-hot-toast" -- src`
```text
src/lib/toastLibraryGuard.test.ts:28:    const pattern = /from\s+['"]react-hot-toast['"]/;
```
- 가드 테스트의 정규식 줄 1개만 검출됨 (0 unmigrated files).

## 4. verify 실행 결과 (끝 10줄 및 exit code)
실행 명령:
`cmd /c "node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 ""src/app/[lang]/finance/journal-entries/components/JournalBulkConfirmButton.tsx"" ""src/app/[lang]/finance/vat/components"" ""src/app/[lang]/settings/audit-logs/components/AuditLogsContent.tsx"" src/components/dashboard/LocalAiToggle.tsx src/components/finance/ManualCardModal.tsx src/components/finance/journal/JournalTemplateMenu.tsx src/hooks/finance/journal src/hooks/useAgingChart.ts src/hooks/useBudgetControl.ts src/hooks/useCollaborationTasks.ts src/hooks/useEquipments.ts src/hooks/useEquipments.scope.test.ts src/hooks/useTaxFinance.tsx src/hooks/useTreasuryFlows.ts src/lib/toastLibraryGuard.test.ts && npx vitest run src/hooks src/lib/toastLibraryGuard.test.ts ""src/app/[lang]/finance"" ""src/app/[lang]/settings"" src/components/finance src/components/dashboard && node scripts/harness/line-guard.mjs"`

실행 출력 (끝 10줄):
```text
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-toast1


 Test Files  48 passed (48)
      Tests  245 passed (245)
   Start at  07:53:58
   Duration  10.44s (transform 13.31s, setup 0ms, import 43.27s, tests 6.01s, environment 7ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
- exit code: 0
