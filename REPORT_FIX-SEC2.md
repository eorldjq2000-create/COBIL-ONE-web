# REPORT FIX-SEC2

## 1. 수정 파일 목록 (owns 대조)
- `src/app/api/audit/access-logs/route.ts` (61줄)
- `src/app/api/audit/access-log-reviews/route.ts` (57줄)
- `src/utils/permissions/auditManager.ts` (31줄, attempt 2 신규)
- `src/utils/permissions/auditManager.test.ts` (73줄, attempt 2 신규)
- `src/app/api/audit/auditManagerAuth.ts` (attempt 2 git rm)
- `src/app/api/audit/auditManagerAuth.test.ts` (attempt 2 git rm)
- `src/app/api/audit/access-logs/route.realPermission.test.ts` (143줄)
- `REPORT_FIX-SEC2.md`

## 2. 이전 → 이후 비교
| 구분 | 이전 (화면용 판정 hasPermission) | 이후 (서버 순수 isAuditManager) |
| --- | --- | --- |
| **판정 함수 위치** | `src/utils/permissions/clientPermissions.ts` (`hasPermission`) | `src/utils/permissions/auditManager.ts` (`isAuditManager`) |
| **일반 직원 (staff, 권한 미설정)** | 허용 (`permValue !== false` 기본 허용 구멍) | **403 Forbidden 차단** |
| **staff + custom_permissions.canManageSettings: true** | 허용 | **허용 (200 OK)** |
| **master / admin** | 허용 | **허용 (200 OK)** |
| **문자열 'true' / 숫자 1 / 최상위 필드만 존재** | 기본 허용 | **엄격하게 false (403 Forbidden)** |
| **null / undefined / 비객체** | 런타임 오류 또는 오작동 위험 | **안전하게 false (403 Forbidden)** |

## 3. 항목별 구현 결과
1. **auditManager.ts (`src/utils/permissions/auditManager.ts`)**:
   - `view-inline-guard` 규칙 준수를 위해 공용 권한 폴더(`src/utils/permissions/`)로 배치.
   - 비객체/배열/null/undefined는 false 반환.
   - `role === 'master' || role === 'admin'`은 true 반환.
   - 그 외는 `custom_permissions` 객체 내 `canManageSettings === true`일 때만 true 반환.
2. **두 route.ts (`access-logs/route.ts`, `access-log-reviews/route.ts`)**:
   - `clientPermissions` / `hasPermission` import 제거.
   - `canManage`를 `isAuditManager(auth.userData)` (`@/utils/permissions/auditManager`)로 교체.
   - 응답 상태, 순서, 에러 핸들링, WORM 감사로그 등 기존 로직 100% 보존.
3. **auditManager.test.ts (`src/utils/permissions/auditManager.test.ts`)**:
   - master/admin 허용, staff 필드 부재/null 차단, 문자열 'true'/1 차단, boolean true 허용, 비객체 차단, 최상위 필드 단독 차단 등 단위 테스트 9건 작성 완료.
4. **access-logs/route.realPermission.test.ts**:
   - `clientPermissions` 목(mock) 없이 실제 판정 검증.
   - access-logs GET: staff 차단(403 및 로더 미호출), staff+권한 허용(200), admin 허용(200).
   - access-log-reviews POST: staff 차단(403 및 WORM/DB 미호출), staff+권한 허용(200 및 WORM/DB 호출).
5. **검증 및 하네스 게이트 통과**:
   - `view-inline-guard` (0 violations PASS), `error-leak-guard` (PASS), `tsc` (PASS), `eslint` (PASS), `vitest` (PASS), 화면용 판정 잔존 검사 (OK), `line-guard` (28/28 PASS).

## 4. verify 실행 결과 (끝 10줄)
```
 PASS  src/app/api/audit/access-log-reviews/route.test.ts
 PASS  src/app/api/audit/access-logs/route.test.ts

 Test Files  8 passed (8)
      Tests  39 passed (39)
   Start at  21:39:59
   Duration  1.84s (transform 581ms, setup 0ms, import 9.94s, tests 145ms, environment 2ms)

OK
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 5. 미처리 항목
- 없음 (100% 완료)

## 6. 범위 밖 발견 사항
- 없음 (owns 범위 엄격 준수)
