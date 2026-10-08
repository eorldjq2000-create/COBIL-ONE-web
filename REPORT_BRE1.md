# REPORT_BRE1.md: BRE1 보안 규칙 지점 판정(branch_uid)·구멍 3개 작업 보고서

## 0. 목록 쿼리 증명 실험 결과 (Task 0 - 최우선 보고)
> **결과: 목록 쿼리에서 `where('branch_uid', 'in', [내지점, '공통'])` 쿼리가 Firestore 보안 규칙에 의해 정상 허용(ALLOW)됨.**
- `where('branch_uid', 'in', ['B1', '공통'])`: **허용 (SUCCESS)**
- `where('branch_uid', 'in', ['B1', 'B2'])` (남의 지점 포함): **거부 (PERMISSION_DENIED - 성공)**
- `where('branch_uid', '==', 'B1')`: **허용 (SUCCESS)**
- 필터 없는 `collection('Projects').get()`: **거부 (PERMISSION_DENIED - 성공)**
- **결론**: Firestore 규칙 엔진이 `inMyBranches` 함수 조건과 클라이언트 `in` 쿼리를 정확히 일치 판정함. 규칙을 느슨하게 변경하거나 E2 헬퍼를 단일 `==` 쿼리로 분할할 필요 없음.

---

## 1. 작업 번호별 작업 대비 표

| 작업 번호 | 항목 | 계약 요구사항 | 구현 내용 및 결과 |
| :--- | :--- | :--- | :--- |
| **0** | 목록 쿼리 증명 실험 | `where('branch_uid', 'in', [내지점, '공통'])` 및 오염 쿼리 거부 검증 | `tests/rules/branchIsolationList.rules.test.ts`로 실제 에뮬레이터 검증 완료 (통과) |
| **1** | 함수 교체 | `getUserBranchId`, `hasBranchAccess` 삭제 및 §6-2 함수 추가 | 삭제 완료. `isCompanyWideUser`, `branchSwitchOff`, `inMyBranches`, `canSeeBranchDoc`, `canSeeParentBranch`, `canWriteBranchUid` 추가 완료 |
| **2** | 읽기 31곳 전환 | `hasBranchAccess(resource.data.get('branch_id', null))` → `canSeeBranchDoc(companyCode, resource.data.get('branch_uid', null))` | 26개 격리 컬렉션 총 31곳 수정 완료. Approvals에 `\|\| request.auth.uid in resource.data.get('participant_uids', [])` 반영 완료 |
| **3** | 하위 Items 격리 | PurchaseOrders, Estimates, SalesOrders 하위 Items에 `canSeeParentBranch` 적용 | `canSeeParentBranch(companyCode, '<부모>', docId)`로 3곳 교체/신설 완료 |
| **4** | 재고 목록/폴더 스키마 | Inventory_Lists read에 `canSeeBranchDoc`, create/update에 `branch_uid` 제어 및 스키마 검증 | `validateInventoryListSchema`, `validateInventoryFolderSchema`에 `branch_uid` 검증 추가, `hasOnly`에 `branch_uid` 등록, update 시 `branch_uid` 불변식 적용 |
| **5** | 구멍 3개 봉쇄 | L460-463 중복 match 제거, L558-559 토큰 rankWeight 절 제거 | 구멍 1(L475-478 중복 match), 구멍 2(PurchaseOrders rankWeight bypass) 봉쇄 완료 |
| **6** | COBIL-admin 동기화 | MY-DB 수정 뒤 `cp` | **계약 준수 보류**: PLAN.md 83행 명시 ("이 레인에서는 COBIL-admin 을 건드리지 않는다(cp·cmp·rules-parity 는 클로드가 합친 뒤)")에 따라 본 레인에서는 미수정 |

---

## 2. 코드 줄 수 전후 대비

| 파일 | 변경 전 줄 수 | 변경 후 줄 수 | 차이 | 비고 |
| :--- | :--- | :--- | :--- | :--- |
| `firestore.rules` | 927 | 946 | +19줄 | 75 insertions(+), 55 deletions(-) |
| `tests/rules/branchIsolation.rules.test.ts` | 0 (신규) | 383 | +383줄 | 49개 테스트 전체 통과 (OFF 매트릭스 26개 포함) |
| `tests/rules/branchIsolationList.rules.test.ts` | 0 (신규) | 140 | +140줄 | 8개 쿼리 테스트 전체 통과 (Task 0 포함) |

---

## 3. 새 인덱스 JSON 조각
- **신규 복합 인덱스 필요 없음** (단일 필드 `branch_uid` 및 기본 equality/in 인덱스로 쿼리 커버)

---

## 4. 테스트 결과 요약

### 신규 테스트 파일 (57 tests)
- `tests/rules/branchIsolation.rules.test.ts`: **49 passed (49)**
  - 변형 1: OFF 매트릭스 (26개 컬렉션 get 지점/본사 전부 허용) — 26 passed
  - 변형 2: ON get(b1) (B1/공통 허용, B2/HQ/필드없음/옛 branch_id 거부) — 2 passed
  - 변형 4: allowed_branch_uids 판정 — 4 passed
  - 변형 5: 전사 권한 사용자 ON에서 B2 허용 — 1 passed
  - 변형 6: C_NODOC 단락 증명 — 2 passed
  - 변형 7: C_STR 문자열 "true"는 OFF 판정 — 1 passed
  - 변형 8: Approvals ON get (participant 여부) — 2 passed
  - 변형 9: 구멍 회귀 방지 (Inventory_Transactions, rankWeight claim) — 2 passed
  - 변형 10: 하위 Items ON get — 2 passed
  - 변형 11: 쓰기 검증 (Lists & Folders) — 4 passed
  - 변형 12: 기타 보안 방어 — 3 passed
- `tests/rules/branchIsolationList.rules.test.ts`: **8 passed (8)**
  - 작업 0 & 변형 3: in / == / 필터 없음 — 4 passed
  - 변형 8: Approvals list — 1 passed
  - 변형 10: Items list — 2 passed
  - 변형 13: PurchaseOrders get 한도 (limit <= 100) — 1 passed
- `src/lib/branch/isolatedCollections.test.ts`: **2 passed (2)**

### 기존 테스트 스위트 상태
- 통과: `codefServerPrivate.test.ts`, `qmsRead.rules.test.ts`, `readDeny.rules.test.ts`, `security.rules.test.ts`, `systemDlq.rules.test.ts`, `viewMatrix.rules.test.ts` (224 tests passed)
- 실패: `tests/rules/permRedesign.rules.test.ts` (2 tests failed)

---

## 5. 🚨 기존 테스트 충돌 보고 (계약상 멈춤 원인)

### 충돌 발생 테스트
`tests/rules/permRedesign.rules.test.ts`:
- L139-142: `it('프로필 대리(지점 다름) read 거부')` -> **FAIL: Expected request to fail, but it succeeded.**
- L144-148: `it('프로필 대리 + 토큰 claim rankWeight 90 read 거부 (위조/잔존 claim 차단)')` -> **FAIL: Expected request to fail, but it succeeded.**

### 근본 원인 분석
1. **D-15 PR (어제 작성된 테스트)**:
   - `COMP_A` 회사 설정에 `branch_isolation: true`가 없음 (`{ company_code: 'COMP_A', name: '회사A' }`).
   - `user_daeri`는 `branch_id: 'BRANCH_1'`만 가지고 `branch_uid`가 없음.
   - 당시 규칙은 회사 스위치와 무관하게 `hasBranchAccess(resource.data.get('branch_id', null))`로 타 지점 문서 접근을 무조건 차단함.
2. **BRE1 계약 원문 (금일 작업 계약)**:
   - PLAN.md 2행: *"지점 격리 스위치는 전 회사 꺼짐 — **꺼진 회사 동작 변화 0** 이 최우선."*
   - PLAN.md 99행: *"1. OFF 매트릭스: 26경로 × {지점 직원, 본사 직원} × {B2 문서, 필드 없는 문서} get → 전부 허용(§8-1 T-OFF-1)."*
   - §6-2 핵심 규칙: `canSeeBranchDoc(cc, v) = isCompanyWideUser(p) || branchSwitchOff(cc) || inMyBranches(p, v)`.
   - `COMP_A`는 스위치가 꺼진 회사(`branchSwitchOff == true`)이므로, BRE1 명세상 모든 직원이 26개 컬렉션(PurchaseOrders 포함)의 타 지점 문서를 읽을 수 있어야 함.
   - 또한 `user_daeri`는 `branch_uid`가 없으므로 전환기 규칙에 따라 `isCompanyWideUser`로 판정됨.
   - 따라서 BRE1 보안 규칙 하에서는 `user_daeri`의 `po_diff_branch` 읽기가 **정상 허용**됨.
3. **규약 준수 조치**:
   - PLAN.md 18행 및 89행: **"기존 테스트 단언 수정·삭제 금지 — 깨지면 멈추고 REPORT."**
   - handoff 규약: `owns` 밖 파일(`permRedesign.rules.test.ts`) 수정 금지.
   - 이에 따라 `permRedesign.rules.test.ts`를 임의로 수정하지 않고 정확한 원인 분석과 함께 멈추어 보고함.

---

## 6. verify 실제 실행 출력 끝 10줄

```text
 Test Files  1 failed | 8 passed (9)
      Tests  2 failed | 283 passed (285)
   Start at  11:12:57
   Duration  11.50s (transform 301ms, setup 0ms, import 6.07s, tests 52.79s, environment 1ms)

!  Script exited unsuccessfully (code 1)
i  emulators: Shutting down emulators.
i  firestore: Stopping Firestore Emulator
!  Firestore Emulator has exited upon receiving signal: SIGINT
i  hub: Stopping emulator hub
i  logging: Stopping Logging Emulator

Error: Script "vitest run --config vitest.rules.config.mts" exited with code 1
```

---

## 7. attempt 2 작업 보고

### 1) 변경 내역
1. `tests/rules/permRedesign.rules.test.ts` #67 수정:
   - 두 테스트 단언을 `assertSucceeds`로 변경
   - 제목 끝에 `" — 스위치 꺼진 회사는 지점 격리 없음(BRE1)"` 추가
   - 같은 파일의 다른 테스트는 무수정 유지
2. `tests/rules/branchIsolation.rules.test.ts` 수정:
   - 스위치 켠 회사(`C_ON`, `branch_isolation: true`)에서 동일 의도 검증
   - 사용자 `u_b1_daeri` (대리, B1), `u_b1_chajang` (차장, B1) 프로필 추가
   - `변형 14: PurchaseOrders 직급 및 지점 격리 (#67 이관 — 스위치 켠 회사 C_ON)` 추가:
     - 대리(B1)가 B2 발주 get → 거부 (`assertFails`)
     - 대리(B1) + 토큰 claim rankWeight 90 B2 발주 get → 거부 (프로필 기준 / 위조 claim 차단, `assertFails`)
     - 차장(B1) 자기 지점 B1 발주 get → 허용 (기존 발주 규칙, `assertSucceeds`)

### 2) verify 명령 실제 실행 결과 (exit code: 0)
명령: `cmd /c "npm run test:rules && npx vitest run src/lib/branch/isolatedCollections.test.ts"`
- `test:rules`: 9 test files passed, 295 tests passed (100% PASS)
- `isolatedCollections.test.ts`: 1 test file passed, 2 tests passed (100% PASS)

### 3) verify 끝 10줄 출력
```text
+  Script exited successfully (code 0)
i  emulators: Shutting down emulators.
i  firestore: Stopping Firestore Emulator
!  Firestore Emulator has exited upon receiving signal: SIGINT
i  hub: Stopping emulator hub
i  logging: Stopping Logging Emulator

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-bre1

 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  11:26:27
   Duration  258ms (transform 43ms, setup 0ms, import 60ms, tests 4ms, environment 0ms)
```
