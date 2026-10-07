# REPORT_P1: D-15 P1 인사 보기/쓰기 분리 및 권한 정비 완료 보고서

## 1. 작업 1~6 대비 표

| 작업 번호 | 항목 | 대상 파일 | 계획 요구사항 | 실제 구현 내역 | 줄 수 |
|---|---|---|---|---|---|
| 작업 1 | 키 등록 | `src/contexts/auth/types.ts` | `canWriteHR`, `canManagePermissions`, `canViewAllBranchFinance` 권한 키 타입 추가 | `UserPermissions` 인터페이스에 3개 필드 추가 완료 | 67줄 |
| 작업 2 | 엄격 opt-in | `src/utils/permissions/clientPermissions.ts` | `STRICT_OPT_IN_KEYS`에 새 권한 키 4개 추가 (`canWriteHR`, `canManagePermissions`, `canViewAllBranches`, `canViewAllBranchFinance`) | `STRICT_OPT_IN_KEYS` 배열에 4개 키 추가하여 정확히 `true`일 때만 허용 | 193줄 |
| 작업 3 | 서버 판정 분리 | `src/utils/permissions/serverPermissions.ts` | `canWriteHrServer`, `canViewHrServer` 신설, `canManageHrServer`를 `canWriteHrServer`와 동일하게 재정의 및 D-15 주석 추가 | `canWriteHrServer` 구현, `canViewHrServer` 구현, `canManageHrServer` 재정의 및 주석 추가 완료 | 194줄 |
| 작업 4 | 클라이언트 판정 분리 | `src/utils/permissions/clientPermissions.ts` | `canManageHr`에서 `canViewHR` 제거 및 `canWriteHR === true \|\| canViewAllPayroll === true`로 변경 | `canManageHr` 함수 업데이트 완료 (인사 쓰기 기준으로 변경) | 193줄 |
| 작업 5 | 소비처 정리 (인사 라우트) | 다수 라우트 | 보기 경로 `canViewHrServer`, 쓰기 경로 `canManageHrServer`, recruiting/wbs-timesheet 매트릭스·대표 별도 허용 제거 | • `staff/effective-permissions/route.ts:31`: `canViewHrServer`<br>• `education/route.ts:158`: OCR `canViewHrServer`<br>• `recruiting/route.ts:35-37`: `canManageHrServer`만 적용<br>• `wbs-timesheet/route.ts:15,24`: 쓰기 `canManageHrServer`<br>• `staff-invites/route.ts:14`: `canViewHrServer`<br>• `contracts/route.ts`, `leave/adjust/route.ts`: 쓰기 `canManageHrServer` 유지 | 모두 <=200줄 |
| 작업 6 | approval 최상위 필드 정정 | `src/app/api/approval/doc/route.ts`<br>`src/app/api/approval/verify/route.ts` | `userData.canViewHR` 오탐지 필드를 `Boolean(canViewHrServer(userData))`로 정정 | 두 라우트 모두 `canViewHrServer`를 통해 정정 완료 | 144줄<br>72줄 |

## 2. 신규 생성 테스트 (각 200줄 이하)

1. `src/utils/permissions/hrWriteSplit.test.ts` (123줄):
   - 설계 §3 #59 검증 (엄격 opt-in 4개 키, 문자열 `"true"` 거부, `canManageHr`, `canWriteHrServer`, `canViewHrServer` 조합 13개 케이스 통과)
2. `src/app/api/hr/hrWriteSplit.routes.test.ts` (168줄):
   - 설계 §3-3 #29~31 검증 (인사 쓰기 라우트 5곳 `canViewHR`만 보유 시 403 + Firestore 쓰기 0회, `canWriteHR` 보유 시 정상 통과, staff-invites GET `canViewHR`로 200 통과, recruiting 매트릭스 전용 `canViewHR` 쓰기 403 차단)

## 3. 픽스처 추가한 기존 테스트 목록 (파일 및 라인)

| 파일 경로 | 수정 라인 | 수정 내용 |
|---|---|---|
| `src/utils/permissions/clientPermissions.test.ts` | 187 | 행위자 픽스처에 `canWriteHR: true` 추가 |
| `src/utils/permissions/serverPermissions.test.ts` | 185 | 행위자 픽스처에 `canWriteHR: true` 추가 |
| `src/app/api/hr/contracts/route.perm.test.ts` | 108 | 행위자 픽스처에 `canWriteHR: true` 추가 |
| `src/app/api/hr/education/route.perm.test.ts` | 72 | 행위자 픽스처에 `canWriteHR: true` 추가 |
| `src/app/api/hr/education/route.test.ts` | 93, 96 | 행위자 픽스처에 `canWriteHR: true` 추가 |
| `src/app/api/hr/leave/adjust/route.test.ts` | 86, 130 | 행위자 픽스처에 `canWriteHR: true` 추가 |
| `src/app/api/hr/staff/route.perm.test.ts` | 99 | 행위자 픽스처에 `canWriteHR: true` 추가 |
| `src/app/api/hr/staff/route.test.ts` | 81, 116, 129, 142, 155, 167, 179 | 행위자 픽스처에 `canWriteHR: true` 추가 |
| `src/app/api/hr/staff-invites/route.test.ts` | 15 | `serverPermissions` 목 정의에 `canViewHrServer: mocks.canManageHrServer` 추가 |

## 4. verify 실행 결과 (끝 10줄)

```text
PASS view-inline guard: 0 violations found
[Error Leak Guard] 에러 원문 노출 매치 건수: 92 (기준선: 94)
[Error Leak Guard] PASS: 기준선을 92로 낮출 수 있습니다. (현재: 92 / 기존: 94)

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-p1

 Test Files  71 passed (71)
      Tests  584 passed (584)
   Start at  17:14:26
   Duration  9.07s (transform 6.07s, setup 0ms, import 93.42s, tests 1.87s, environment 13ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
- 최종 종료 코드: `0` (ALL GATES PASSED)
