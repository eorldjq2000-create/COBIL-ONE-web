# REPORT SEC5

## 1. 수정한 파일 목록 (owns 대조)
- `src/app/api/trade/quotations/[id]/convert-to-order/route.ts` (수정, owns 일치)
- `src/app/api/trade/quotations/[id]/convert-to-order/route.perm.test.ts` (신규, owns 일치)
- `src/app/api/export/[entity]/route.ts` (수정, owns 일치)
- `src/app/api/export/[entity]/route.branch.test.ts` (신규, owns 일치)
- `src/app/[lang]/orders/quotations/page.tsx` (수정, owns 일치)
- `src/app/api/trade/quotations/[id]/convert-to-order/route.test.ts` (수정 - permissions 목 추가, owns 일치)
- `src/app/api/trade/quotations/[id]/convert-to-order/route.branch.test.ts` (수정 - permissions 목 추가, owns 일치)
- `REPORT_SEC5.md` (신규, owns 일치)

## 2. 변경 요약
- **견적→수주 전환 권한 검증**: `convert-to-order/route.ts`에서 트랜잭션 전 `role === 'master' || role === 'admin'` 확인, 미충족 시 `checkWritePermission(uid, company_code, 'canWriteSales', db)`로 검증하여 미보유 시 403 `{ error: '수주를 만들 권한이 없습니다.' }` 반환 및 트랜잭션 0회 보장.
- **내보내기 지점 범위 격리**: `export/[entity]/route.ts`에서 `isIsolatedCollection(spec.collection)` 판정 후 격리 대상만 `readBranchSwitch` 및 `branchScope` 적용하여 `filterByScope` 수행. 행 수 제한 및 잘림 판정 재계산. 미격리(Items/Clients)는 동작 불변 및 Companies 읽기 0회.
- **견적 화면 전환 버튼 숨김**: `quotations/page.tsx` 580행에서 `q.status !== 'ACCEPTED' && (q.status as string) !== 'CONVERTED'`로 변경하여 전환된 견적서 버튼 은닉.
- **새 테스트 2개 추가**:
  - `route.perm.test.ts`: 미인증 401, 권한 미보유 403 & 쓰기 0회, 권한 보유 200, master/admin 통과 (4 passed).
  - `route.branch.test.ts`: 스위치 off, 스위치 on + B1, 이사 전사, Clients 미격리/Companies 읽기 0회, 0행 헤더만 (5 passed).
- **기존 테스트 목 추가 (attempt 2)**:
  - `convert-to-order/route.test.ts` 및 `convert-to-order/route.branch.test.ts`에 `vi.mock('@/utils/permissions', () => ({ checkWritePermission: vi.fn(async () => true) }))` 추가하여 기존 사용자 시나리오에서 쓰기 권한 통과 목킹.

## 3. 게이트 실행 결과 (attempt 2)
- `node scripts/harness/error-leak-guard.mjs`: PASS
- `node scripts/harness/kst-guard.mjs`: PASS
- `node scripts/harness/modal-portal-guard.mjs`: PASS
- `node scripts/harness/view-inline-guard.mjs`: PASS
- `npx tsc --noEmit -p .`: PASS (exit code 0)
- `npx eslint`: PASS (exit code 0)
- `npx vitest run "src/app/api/trade/quotations" "src/app/api/export" src/lib/branch`: ALL PASS (18 test files, 149 passed)
- `node scripts/harness/line-guard.mjs`: PASS (28/28)

## 4. attempt 2 verify 끝 10줄
```text
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-sec5


 Test Files  18 passed (18)
      Tests  149 passed (149)
   Start at  01:26:59
   Duration  4.11s (transform 1.53s, setup 0ms, import 25.44s, tests 2.11s, environment 3ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
