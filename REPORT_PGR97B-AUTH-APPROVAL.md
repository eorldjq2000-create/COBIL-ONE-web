# PGR97B-AUTH-APPROVAL 구현 보고서

## 1. 개요
- **목적**: 결재 도메인 7개 파일에서 `/api/v2` 전역 `fetch` 호출 시 `Authorization: Bearer` 헤더 누락으로 발생하는 401 오류를 방지하기 위해 공통 인증 함수 `v2AuthFetch`로 교체.
- **수정 범위 (`owns`)**:
  - `src/components/approval/approval-form/useApprovalFormData.ts`
  - `src/components/approval/ApprovalFormManage.tsx`
  - `src/components/approval/form-manage/ApprovalFormCreateModal.tsx`
  - `src/components/approval/form-manage/ApprovalFormEditLineModal.tsx`
  - `src/hooks/approval-dashboard/approvalActions.ts`
  - `src/hooks/approval-dashboard/approvalProcessActions.ts`
  - `src/hooks/approval-dashboard/approvalWithdrawActions.ts`
  - `src/components/approval/__tests__/w4ApprovalDetailActions.ui.test.tsx`
  - `REPORT_PGR97B-AUTH-APPROVAL.md`

---

## 2. §0 실패하는 테스트 선행 검증

- **테스트 파일**: `src/components/approval/__tests__/w4ApprovalDetailActions.ui.test.tsx`
- **추가된 테스트**: `'v2 act 호출에 Supabase Bearer 를 붙인다'`
- **실패 확인 결과 (exit code 1)**:
```
 FAIL  src/components/approval/__tests__/w4ApprovalDetailActions.ui.test.tsx > W4 Approval Detail Actions via v2 Engines > v2 act 호출에 Supabase Bearer 를 붙인다
AssertionError: expected null to be 'Bearer tok-appr' // Object.is equality

- Expected:
"Bearer tok-appr"

+ Received:
null

 ❯ src/components/approval/__tests__/w4ApprovalDetailActions.ui.test.tsx:134:65
    132|       expect(actCalls.length).toBeGreaterThanOrEqual(2);
    133|       for (const [, init] of actCalls) {
    134|         expect(new Headers(init?.headers).get('Authorization')).toBe('…
       |                                                                 ^
    135|       }
    136|     } finally {
```
- **원인 분석**: `processApprovalDocAction` 및 `withdrawApprovalDocAction`에서 전역 `fetch`를 직접 호출하여 `Authorization` 헤더가 부착되지 않고 `null`로 수신됨.

---

## 3. §1 파일별 교체 내역 및 v2AuthFetch 개수

| 파일 | 줄 | v2AuthFetch 개수 |
|---|---|:---:|
| `src/components/approval/approval-form/useApprovalFormData.ts` | :42 | 1개 |
| `src/components/approval/ApprovalFormManage.tsx` | :33, :84 | 2개 |
| `src/components/approval/form-manage/ApprovalFormCreateModal.tsx` | :38, :75 | 2개 |
| `src/components/approval/form-manage/ApprovalFormEditLineModal.tsx` | :40, :77 | 2개 |
| `src/hooks/approval-dashboard/approvalActions.ts` | :118, :138 | 2개 |
| `src/hooks/approval-dashboard/approvalProcessActions.ts` | :93 | 1개 |
| `src/hooks/approval-dashboard/approvalWithdrawActions.ts` | :30, :73 | 2개 |
| **합계** | **12개 줄** | **12개** |

- 모든 호출부에서 기존 파라미터, 헤더(`Content-Type`, `x-company-id`, `Idempotency-Key` 등), 본문, `await` 구조는 그대로 유지하고 `fetch(`만 `v2AuthFetch(`로 교체하였습니다.

---

## 4. Verify 결과 (전체 exit code 0)

1. **`npx tsc --noEmit -p .`**: PASS (exit 0)
2. **`npx vitest run src/hooks/approval-dashboard src/hooks/approval`**: PASS (exit 0)
   - 4 test files passed, 27 tests passed
3. **`npx vitest run -c vitest.ui.config.mts src/components/approval`**: PASS (exit 0)
   - 8 test files passed, 21 tests passed (신규 추가 테스트 포함 전체 통과)
4. **`node scripts/harness/line-guard.mjs`**: PASS (exit 0)
   - 200줄 초과 파일 개수: 0 (기준선: 0)
5. **`node scripts/harness/direct-fetch-ratchet.mjs`**: PASS (exit 0)
   - 직접 fetch/axios 호출 파일 수: 111개 (기준선 129개 대비 감소)
6. **`node scripts/harness/view-inline-guard.mjs`**: PASS (exit 0)
   - 0 violations found
7. **`node scripts/harness/modal-portal-guard.mjs`**: PASS (exit 0)
   - 1443 files scanned, 0 unportaled modal elements
8. **`npm run lint`**: PASS (exit 0)
   - errors=0 warnings=220 max=220
