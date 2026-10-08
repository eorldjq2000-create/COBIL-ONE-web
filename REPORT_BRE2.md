# REPORT BRE2 — 클라이언트 지점 범위 헬퍼·알림센터

## 1. 작업 번호별 대비 표

| 작업 번호 | 요구사항 | 구현 내용 | 결과 |
|---|---|---|---|
| **작업 1** | AppUser 에 `branch_uid`(string\|null)·`allowed_branch_uids`(문자열만)·`branch_isolation`(회사 문서 `=== true`) 추가. `branch` 매핑은 추가하지 않음 | `src/contexts/auth/types.ts` 인터페이스 확장 및 `buildAppUser.ts`에서 엄격한 필터링/boolean 검증 반영, admin 사용자 기본값 처리 | 완료 (PASS) |
| **작업 2** | `clientScope.ts` 구현: `setClientBranchScope`·`getClientBranchScope`(기본 'ALL')·`getScopedDocs`·`subscribeScoped`. 'ALL' 시 원 호출·반환, 지점 목록 시 chunk(floor(30/baseDisjunctions)) 분할 및 다중 쿼리 병합, 중복 제거, 정렬/limit 반영, 단일 해제 함수 | `src/lib/branch/clientScope.ts` 구현 및 `clientScope.test.ts` 7개 단위 테스트로 전체 분기 및 리스너 해제 검증 | 완료 (PASS) |
| **작업 3** | `updateAppUser` 의 `setAppUser` 직전에 `setClientBranchScope(branchScope(builtUser, builtUser.branch_isolation === true))` 호출. 200줄 상한 유지(parts 추출) | `src/contexts/auth/useUserDocSubscription.parts.ts`로 날짜 fallback 로직 추출하여 196줄 유지, branchScope 연동 완료 | 완료 (PASS) |
| **작업 4** | `useAlarmCenter`의 `onSnapshot(q, ...)`를 `subscribeScoped(q, ...)`로 교체 | `src/components/alarm-center/useAlarmCenter.ts`에서 `subscribeScoped` 적용 및 옵션 `{ orderBy: "created_at", direction: "desc", limit: 50 }` 전달 | 완료 (PASS) |

## 2. 줄 수 전후 비교 (200줄 규칙 준수)

| 파일 경로 | 수정 전 줄 수 | 수정 후 줄 수 | 비고 |
|---|---|---|---|
| `src/contexts/auth/types.ts` | 64 | 69 | 200줄 이하 준수 |
| `src/contexts/auth/buildAppUser.ts` | 149 | 161 | 200줄 이하 준수 |
| `src/contexts/auth/useUserDocSubscription.ts` | 198 | 196 | parts 분리로 200줄 이하 준수 |
| `src/contexts/auth/useUserDocSubscription.parts.ts` | - | 30 | 신규 parts (조건부 허용) |
| `src/components/alarm-center/useAlarmCenter.ts` | 92 | 93 | 200줄 이하 준수 |
| `src/lib/branch/clientScope.ts` | - | 182 | 신규 헬퍼 (200줄 이하) |
| `src/lib/branch/clientScope.test.ts` | - | 153 | 신규 테스트 (200줄 이하) |
| `src/contexts/auth/buildAppUser.branch.test.ts` | - | 87 | 신규 테스트 (200줄 이하) |
| `src/components/alarm-center/useAlarmCenter.scope.test.ts` | - | 124 | 신규 테스트 (200줄 이하) |

## 3. 새 인덱스 JSON 조각

- **해당 없음**: 클라이언트 지점 `in` 쿼리는 기존 단일 필드 및 복합 인덱스를 그대로 활용하며 신규 인덱스 추가 불필요.

## 4. 테스트 이름 목록

### (1) `src/contexts/auth/buildAppUser.branch.test.ts`
- allowed_branch_uids 에서 비문자열(null, 3)을 제거하고 문자열만 유지한다
- 회사 문서의 branch_isolation 이 문자열 "true" 일 때는 false 로 엄격 검증한다
- 회사 문서의 branch_isolation 이 불리언 true 일 때만 true 반환
- buildAdminAppUser 는 branch_uid: null, allowed_branch_uids: [], branch_isolation: false

### (2) `src/lib/branch/clientScope.test.ts`
- 기본 스코프는 ALL 이며, null 전달 시 ALL 로 리셋된다
- 'ALL' → getDocs 1회·같은 객체·같은 반환 / onSnapshot 1회 원 쿼리
- ['B1','공통'] → where 1개 추가 쿼리 1개
- 31개 → 2개 병합·중복 제거 (orderBy 및 limit 반영)
- baseDisjunctions 10 + 범위 4 → 2개 (floor(30/10) = 3)
- onError 전달 (어느 서브쿼리 실패 시 onError 호출)
- 해제 함수가 모든 리스너 해제 (다중 쿼리 unsubscribe 모두 실행)

### (3) `src/components/alarm-center/useAlarmCenter.scope.test.ts`
- useAlarmCenter off (ALL): onSnapshot 1회 원 쿼리 (지점 where 미추가)
- useAlarmCenter on (['B1', '공통']): subscribeScoped 를 통해 branch_uid in where 절 추가
- 알림 열람 권한 없는 일반 사원은 쿼리 실행 0회

## 5. verify 끝 10줄

```
PASS view-inline guard: 0 violations found
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
Test Files  13 passed (13)
Tests  127 passed (127)
```
