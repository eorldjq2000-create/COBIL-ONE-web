# REPORT BRE6 — 창고·폴더 클라이언트 생성에 branch_uid

## 1. 작업 번호별 대비 표

| 번호 | 요구사항 | 변경 전 | 변경 후 (BRE6 적용) | 결과 |
|---|---|---|---|---|
| **작업 1** | 창고 생성 `addDoc`에 `branch_uid` 탑재 | `branch_id`만 저장 (`branch_uid` 부재) | `resolveWarehouseBranchUid`를 통해 지점 직원은 본인 uid(`branch_uid`), 본사·전사는 모달 선택값(`HQ_BRANCH_UID`·`COMMON_BRANCH`·지점 ID)으로 정규화하여 `branch_uid` 저장 | 완료 (PASS) |
| **작업 2** | 폴더 생성 `addDoc`에 `branch_uid` 탑재 | `branch_id`만 저장 | `resolveWarehouseBranchUid(auth.appUser)`를 통해 `branch_uid` 필드 자동 주입 | 완료 (PASS) |
| **작업 3** | 창고 수정 `updateDoc` 페이로드 `branch_uid` 배제 | `updateData`에 `list_name`, `branch_id`만 포함 | `updateDoc` 페이로드에 `branch_uid` 키를 일절 포함하지 않도록 보장 (규칙 E1 무결성 방어) | 완료 (PASS) |
| **작업 4** | `WarehouseCreateModal` 본사/공통/지점 매핑 옵션 | `'본사'` 리터럴 비교 및 `""` 공용창고 | `HQ_BRANCH_UID`·`COMMON_BRANCH` 상수를 사용하고 `isHqBranch` 기반 판정, 지사 사원은 소속 지점 자동 세팅 | 완료 (PASS) |
| **작업 5** | 지점 격리 단위 테스트 작성 | 미존재 | `src/hooks/sidebar/useWarehouseMutations.branch.test.ts` 신규 작성하여 지점 직원, 본사, 전사 지점 선택, update 페이로드 배제 검증 | 완료 (PASS) |

## 2. 줄 수 전후 비교 (200줄 미만 검증)

| 파일 경로 | 수정 전 줄 수 | 수정 후 줄 수 | 200줄 이하 여부 |
|---|---|---|---|
| `src/hooks/sidebar/useWarehouseMutations.ts` | 151 | 185 | 통과 (200줄 이하) |
| `src/hooks/useSidebarMenu.ts` | 117 | 124 | 통과 (200줄 이하) |
| `src/components/sidebar/WarehouseCreateModal.tsx` | 122 | 123 | 통과 (200줄 이하) |
| `src/hooks/sidebar/useWarehouseMutations.branch.test.ts` | - | 124 | 통과 (신규, 200줄 이하) |

- **Line Guard 실측치**: 28개 (기준선 28개 유지, 200줄 초과 파일 증가 0)

## 3. 새 인덱스 JSON 조각

- **해당 없음**: 클라이언트의 창고(`Inventory_Lists`) 및 폴더(`Inventory_Folders`) 직접 `addDoc` 단일 문서 생성이며 복합 쿼리 변경이 없어 신규 인덱스 추가 불필요.

## 4. 테스트 이름 목록

### `src/hooks/sidebar/useWarehouseMutations.branch.test.ts`
1. `지점 직원 → 본인 uid`
2. `본사 → 'HQ'`
3. `전사 선택 'B2' → 'B2'`
4. `전사 선택 '공통' → '공통'`
5. `update 페이로드에 키 없음`

## 5. verify 끝 10줄

```
PASS view-inline guard: 0 violations found
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
Test Files  4 passed (4)
Tests  17 passed (17)
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
