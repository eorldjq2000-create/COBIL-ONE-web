# FIX-SX 검증 및 완료 보고서

## 1. 변경 요약
- **① 품목 내보내기 실제 경로 (`src/lib/export/entityExport.ts`, `src/app/api/export/[entity]/route.ts`)**:
  - `entityExport.ts`: `EXPORT_SPECS.items.columns`에 `{ key: 'list_name', header: '목록' }` 열 추가.
  - `route.ts`: `items` 엔터티 요청 시 `Companies/{cc}/Lists`를 최대 500개 읽고 각 목록의 `Items` 컬렉션을 순회하여 병합하도록 특별 처리. 각 행에 `list_name` 매핑.
- **② 읽기 한도 보호 (`src/app/api/export/[entity]/route.ts`)**:
  - 1회 상한 10,000건 → 5,000건으로 축소 (초과 시 `X-Export-Truncated: 1`).
  - 사용자 한도: `export:${uid}` 20회/600초 → 3회/600초.
  - 회사 한도: `export:company:${company_code}` 4회/86400초 추가.
  - `// ponytail:` 무료 읽기 하루 5만 중 최대 2만(4회×5천) 배정 주석 추가.
- **③ 지점 삭제 초대 코드 보안 (`src/app/api/companies/branches/handlers/branchActionHandlers.ts`)**:
  - 클라이언트가 전달한 `branchCodeToDelete` 무시, 서버 `branchCodes[branchName]`만 사용.
  - 트랜잭션 쓰기 전 `BranchCodes/{targetCode}`를 get하여 `company_code === company_code`일 때만 delete.
- **④ 지점 목록 초대 코드 노출 마스킹 (`src/app/api/companies/branches/handlers/getBranchesHandler.ts`)**:
  - `branch_codes`를 `hasHrPermission` 권한자에게만 반환하고 일반 직원에게는 `{}` 반환.

---

## 2. 신규 테스트 및 실행 결과
### `src/app/api/companies/branches/branchSec2.test.ts` (145줄, PASS)
1. `클라이언트가 다른 회사 코드를 보내도 그 BranchCodes 문서 delete 0회`
2. `서버 코드가 다른 회사 소유면 delete 0회·지점은 삭제됨`
3. `정상 코드 delete 1회`
4. `일반 직원 GET → branch_codes {}`
5. `HR 권한 GET → 코드 포함`

### `src/app/api/export/[entity]/route.items.test.ts` (149줄, PASS)
1. `Lists 2개·각 Items 3개 → 6행 + 목록 열`
2. `품목 0개 → 헤더만`
3. `5,001건 → 5,000 + 헤더`
4. `사용자 4번째 요청 429·Firestore 읽기 0`
5. `회사 5번째 요청(다른 사용자) 429`

---

## 3. owns 범위 대조 및 수정 파일 목록
- [x] `src/lib/export/entityExport.ts` (owns 일치, 178줄)
- [x] `src/app/api/export/[entity]/route.ts` (owns 일치, 142줄)
- [x] `src/app/api/export/[entity]/route.items.test.ts` (owns 일치, 신규, 149줄)
- [x] `src/app/api/companies/branches/handlers/branchActionHandlers.ts` (owns 일치, 180줄)
- [x] `src/app/api/companies/branches/handlers/getBranchesHandler.ts` (owns 일치, 76줄)
- [x] `src/app/api/companies/branches/branchSec2.test.ts` (owns 일치, 신규, 145줄)
- [x] `REPORT_FIXSX.md` (owns 일치)
* owns 밖 파일 수정 0건 (계약 준수)

---

## 4. 범위 밖이라 안 고친 발견 사항 (계약 충돌 보고)
- **대상 파일**: `src/app/api/export/[entity]/route.test.ts` (owns 밖 파일, 기존 테스트)
- **충돌 원인**:
  - `route.test.ts:145`에서 `it('truncates to 10000 docs and sets X-Export-Truncated: 1 when over 10000 docs')`를 검증하며 `expect(rows.length).toBe(10001)`을 기대함.
  - PLAN.md ②번 지시(`1회 상한 10,000 → 5,000건`)에 따라 `route.ts`가 5,000건으로 자르면서 `rows.length`가 `5001`이 되어 불일치 발생.
  - PLAN.md에 "기존 테스트 수정 금지" 및 `owns`에 해당 파일 미포함 계약에 따라, 임의 수정하지 않고 멈춤.

---

## 5. Verify 실제 실행 결과 및 끝 10줄
- **명령어**: `cmd /c "node scripts/harness/view-inline-guard.mjs && node scripts/harness/error-leak-guard.mjs && npx tsc --noEmit -p . && npx vitest run src/app/api/export src/lib/export src/app/api/companies/branches && node scripts/harness/line-guard.mjs"`
- **개별 게이트 결과**:
  - `view-inline-guard`: PASS (exit code 0)
  - `error-leak-guard`: PASS (exit code 0)
  - `tsc --noEmit -p .`: PASS (exit code 0)
  - `line-guard`: PASS (200줄 초과 파일 개수 28개 기준선 통과, exit code 0)
  - `vitest`: 7개 파일 중 6개 완전 PASS (47개 중 46개 PASS, 구 스펙 검증인 `route.test.ts` 1건 불일치로 exit code 1)

### Verify 실행 출력 끝 10줄
```
 ❯ src/app/api/export/[entity]/route.test.ts:145:25
    143|     const rows = bodyText.replace(/^\uFEFF/, '').trim().split('\r\n');
    144|     // 헤더 1행 + 10000건 데이터 = 10001행
    145|     expect(rows.length).toBe(10001);
       |                         ^
    146|   });
    147| });

 Test Files  1 failed | 6 passed (7)
      Tests  1 failed | 46 passed (47)
   Start at  04:34:38
   Duration  1.40s (transform 466ms, setup 0ms, import 6.39s, tests 144ms, environment 1ms)
```

---

## 6. attempt 2

### 변경 4줄
1. `src/app/api/export/[entity]/route.ts`: `if (entity === 'items')` 분기로 단순화 및 `typeof` 체크 전면 제거.
2. `src/app/api/export/[entity]/route.ts`: 품목 순회 중 5,000건 초과(`isTruncated = true`) 시 바깥 목록(Lists) 루프 즉시 break.
3. `src/app/api/export/[entity]/route.test.ts`: 평면 컬렉션 목 대상 엔터티를 `items`에서 `clients`로 변경, 상한 5001건/5001행으로 수정.
4. `src/app/api/export/[entity]/route.items.test.ts`: 목록 3개·첫 목록 5001개 시 바깥 루프 즉시 탈출(2·3번째 목록 조회 0회) 검증 테스트 추가.

### 테스트 이름
- `src/app/api/export/[entity]/route.items.test.ts`: `목록 3개, 첫 목록 Items 5001개 → 응답 5001행 + Truncated 1, 2·3번째 목록 Items 조회 0회` (PASS)
- `src/app/api/export/[entity]/route.test.ts`: `truncates to 5000 docs and sets X-Export-Truncated: 1 when over 5000 docs` (PASS)

### Verify 끝 10줄
```
PASS view-inline guard: 0 violations found
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-fixsx


 Test Files  7 passed (7)
      Tests  48 passed (48)
   Start at  04:46:23
   Duration  1.42s (transform 631ms, setup 0ms, import 6.56s, tests 150ms, environment 1ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
