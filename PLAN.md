# 생산 라우팅 PIN 이중서명 — 진짜 검증으로 수정 (사번 체계 신설 포함)

## Context

"공정 긴급 우회 승인(2인 서명)" 기능(`RoutingBypassModal.tsx` → `useBypassRouting.ts` → `POST /api/scm` `BYPASS_ROUTE` → `src/services/scm/scm.service.ts:295-332`)이 실사용 중인데, PIN을 실제로 검증하지 않습니다. 지금은 `worker_pin.length >= 4`, `manager_pin.length >= 4`만 확인하고 통과시키면서 `verified_2person_signature: true`로 저장하고 `AuditTrailLogs`에 "2인 서명 확인됨"으로 기록합니다 — 아무 4자리 문자열이나 넣으면 뚫립니다.

조사 결과 추가로 확인된 것들:
- `src/app/api/production/verify-pin/route.ts`에 SHA-256 해시 검증 로직이 이미 있지만, `Companies/{company_code}/Users/{id}`라는 **존재하지 않는 하위컬렉션 경로**를 조회합니다(실제 스키마는 `Users`가 최상위 컬렉션 — `useStaffManagement.ts` 참고). 이 라우트는 아무데서도 호출되지 않는 orphan입니다.
- `src/app/api/production/routing-move/route.ts`도 같은 잘못된 경로를 쓰고, 매니저 문서를 못 찾으면(=항상 못 찾음) **PIN이 정확히 `'9999'`일 때만 통과**하도록 되어 있는데 이게 `NODE_ENV`와 무관하게 프로덕션에서도 적용됩니다. 인증(`verifyUser`)도 없는 무인증 라우트입니다. 어떤 UI에서도 호출되지 않지만(orphan), URL을 아는 사람은 누구나 직접 호출해서 뚫을 수 있는 실배포된 백도어입니다. **삭제 대상.**
- `pin_hash` 필드는 코드베이스 어디에서도 저장(등록)된 적이 없습니다 — PIN 등록 화면 자체가 없습니다.
- `RoutingBypassModal.tsx`의 "작업자 ID"/"공장장 ID" 입력칸(`WRK-101`, `MGR-001` 형태)은 실제 Firebase UID나 이메일이 아니라 사번(employee_id) 개념인데, `Users` 스키마에 그런 필드가 없습니다.

**사장님 결정**: 사번(employee_id) 체계를 새로 만든다. PIN은 직원 본인이 로그인 후 설정 화면에서 직접 등록/변경한다. 승인 시도 시점에 PIN 미설정 직원이면 먼저 설정하도록 유도한다. 사번 수정 권한은 직급이 아니라 개별 커스텀권한(`canManageEmployeeId`)으로 부여해서, 인사팀 직원도 직급과 무관하게 사번을 지정할 수 있게 한다.

## 목표

### 1. 사번(employee_id) 필드 추가 및 관리자 UI — `StaffTable.tsx`, `api/hr/staff/route.ts`, `StaffEditModal.tsx`
- `UserPermissions` 타입에 새 키 `canManageEmployeeId`를 추가하고, `StaffEditModal.tsx`의 "ERP 모듈 권한" 탭(`canViewDashboard` 등이 있는 곳)에 같은 스타일의 체크박스로 추가하세요.
- `src/app/api/hr/staff/route.ts:78`의 `allowedKeys` 배열에 `"employee_id"` 추가. 이 필드를 수정하려는 요청은 요청자의 `custom_permissions?.canManageEmployeeId === true` 이거나 `isDirectorOrAbove`(기존 이 라우트의 지점장 스코프 체크에서 이미 쓰는 변수)일 때만 허용하도록 이 라우트에 조건을 추가하세요. 둘 다 아니면 403.
- 같은 라우트에서 `employee_id` 저장 시, 같은 `company_code` 내에서 중복되지 않는지 서버에서 검증(Firestore 쿼리로 `where("company_code","==",cc).where("employee_id","==",newId)` 확인 후 본인 문서 제외하고 중복이면 400 에러).
- `StaffTable.tsx`에 사번 열 추가 — `canManageEmployeeId` 커스텀권한을 가진 사용자 또는 이사 이상만 텍스트 입력으로 직접 지정/수정 가능하게. 지금 직급 `<select>`가 있는 자리 근처에 배치.
- 사번이 아직 없는 직원은 빈칸으로 표시(강제 아님 — 관리자가 순차적으로 채워넣을 수 있게).

### 2. 자가 PIN 등록/변경 — `SecuritySettingsSection.tsx`, `useAccountSecurity.ts`
- `SecuritySettingsSection.tsx`(현재 이메일변경/비밀번호변경 2개 카드가 있는 곳)에 3번째 카드 "생산 승인 PIN 설정" 추가. 입력: (PIN이 이미 설정되어 있으면) 기존 PIN 확인 + 새 PIN(4~6자리 숫자) + 재확인. 처음 설정하는 경우엔 기존 PIN 입력칸 생략.
- 새 서버 API 라우트 `src/app/api/production/set-pin/route.ts` (POST): `verifyUser`로 인증, 요청자 본인의 `Users/{uid}` 문서에 대해서만 동작(다른 사람 PIN을 설정 못 하게). 기존 PIN이 있으면 먼저 해시 대조로 확인 후 변경, 없으면 바로 신규 등록. `PIN_SALT` 환경변수로 해싱(기존 `verify-pin/route.ts`의 `hashPin` 로직과 동일한 방식 재사용). `Users/{uid}.pin_hash`에 저장.
- **PIN을 클라이언트에서 직접 Firestore에 쓰지 말고 반드시 이 서버 API를 거치게 하세요** — 해싱을 서버에서만 하기 위함입니다.
- `useAccountSecurity.ts`에 `pinCurrent`/`pinNew`/`pinConfirm`/`isChangingPin`/`handleChangePin` 상태와 핸들러 추가, 위 API 호출.

### 3. 공용 PIN 검증 헬퍼 — `src/lib/production/pinVerification.ts` (신규)
```typescript
export async function resolveAndVerifyPin(
  company_code: string, employee_id: string, plainPin: string, adminDb: FirebaseFirestore.Firestore
): Promise<{ ok: boolean; reason?: 'NOT_FOUND' | 'NO_PIN_SET' | 'INVALID_PIN'; uid?: string }> {
  const snap = await adminDb.collection('Users')
    .where('company_code', '==', company_code)
    .where('employee_id', '==', employee_id)
    .limit(1).get();
  if (snap.empty) return { ok: false, reason: 'NOT_FOUND' };
  const userDoc = snap.docs[0];
  const userData = userDoc.data();
  if (!userData.pin_hash) return { ok: false, reason: 'NO_PIN_SET' };
  const hashedAttempt = hashPin(plainPin); // PIN_SALT 사용, 기존 verify-pin/route.ts와 동일 로직
  if (userData.pin_hash !== hashedAttempt) return { ok: false, reason: 'INVALID_PIN' };
  return { ok: true, uid: userDoc.id };
}
```
`hashPin` 함수(현재 `verify-pin/route.ts`와 `routing-move/route.ts`에 중복 정의됨)도 이 파일로 옮겨서 단일화하세요.

### 4. `BYPASS_ROUTE` 실제 검증 연동 — `src/services/scm/scm.service.ts:295-332`
- `worker_pin.length >= 4`, `manager_pin.length >= 4` 체크를 제거하고, `resolveAndVerifyPin(company_code, worker_id, worker_pin, adminDb)`와 `resolveAndVerifyPin(company_code, manager_id, manager_pin, adminDb)`를 각각 호출.
- 둘 중 하나라도 `ok: false`면 요청을 거부하고, `reason`에 따라 명확한 에러 메시지를 API 응답에 담으세요(`NOT_FOUND`: "해당 사번을 찾을 수 없습니다", `NO_PIN_SET`: "이 직원은 아직 PIN을 설정하지 않았습니다 — 본인 계정으로 로그인 후 설정에서 PIN을 먼저 등록해주세요", `INVALID_PIN`: "PIN이 일치하지 않습니다").
- 검증 성공 시에만 `verified_2person_signature: true`로 저장하세요(지금처럼 무조건 저장 금지).
- 실패한 시도도 `AuditTrailLogs`에 남기세요(`action: "BYPASS_ROUTE_PIN_FAILED"`, 어떤 사번/reason으로 실패했는지 — 단, PIN 원문/해시는 절대 로그에 남기지 마세요).

### 5. 프론트엔드 실패 처리/유도 — `RoutingBypassModal.tsx`, `useBypassRouting.ts`
- `handleBypassRequest`가 API 응답의 에러 코드(`NOT_FOUND`/`NO_PIN_SET`/`INVALID_PIN`)를 구분해서 처리하도록 백엔드가 구조화된 에러(`{ error, reason }`)를 반환하게 하세요.
- `reason === 'NO_PIN_SET'`인 경우, 일반 toast 에러가 아니라 더 눈에 띄는 안내(모달 내 배너 또는 별도 확인창)로 "PIN이 설정되지 않았습니다. 설정 화면으로 이동하시겠습니까?"를 보여주고, 확인 시 `/[lang]/settings`(`SecuritySettingsSection`이 렌더링되는 실제 경로, `src/app/[lang]/settings/page.tsx`)로 이동하는 버튼을 제공하세요.

### 6. 죽은/위험한 중복 라우트 정리
- `src/app/api/production/routing-move/route.ts` — **완전 삭제**. 인증도 없고 `'9999'` 하드코딩 백도어가 있으며 아무 UI에서도 호출 안 되는 확인된 orphan입니다.
- `src/app/api/production/verify-pin/route.ts` — 이 HTTP 라우트를 실제로 호출하는 곳이 있는지 다시 한번 grep으로 확인한 뒤, 없으면 삭제하고 그 로직은 이미 3번에서 만든 `resolveAndVerifyPin` 공용 함수로 대체하세요.

### 7. RankPermissionMatrix — 체크박스 그리드를 모듈별 드롭다운으로 교체
**배경**: 사장님이 화면을 직접 보시고, 지금 직급10×모듈5 = 50칸을 하나씩 체크하는 게 불편하다고 지적. 모듈마다 "이 모듈은 O직급 이상이면 허용" 드롭다운 하나로 바꾸기로 확정(개별 직급 예외는 없음 — 필요하면 개인별 커스텀권한으로 처리).

- `src/components/staff/RankPermissionMatrix.tsx`의 UI를 다음으로 교체하세요: 현재 `RANKS × MODULES` 테이블(직급별 체크박스 행) 대신, **모듈(재무/영업/생산/창고관리/발주승인) 5개마다 한 줄씩**, 각 줄에 `<select>` 드롭다운으로 "이 직급 이상이면 허용" 기준을 고르게 하세요(옵션: 사원(10) ~ 대표(100), 10단계 전부 나열).
- 드롭다운 값이 바뀌면 내부적으로 여전히 기존 `RankPermissionMatrix` 타입(직급×모듈 boolean 객체)을 계산해서 채우세요 — 저장 API(`PUT /api/settings/rank-permissions`)와 백엔드 스키마는 절대 바꾸지 마세요, 화면에서 입력받는 방식만 바뀌는 겁니다. 즉 저장 시 `buildMatrixFromThreshold`와 동일한 방식으로 "이 임계값 직급 이상은 true, 미만은 false"를 5개 모듈 각각에 대해 계산해서 `PUT`으로 보내세요.
- 기존 매트릭스 데이터를 불러올 때(`GET`으로 이미 저장된 매트릭스가 있는 경우), 각 모듈의 현재 값들이 "어떤 단일 임계값 형태"와 정확히 일치하지 않을 수 있습니다. 이 경우 드롭다운 초기값은 "true로 설정된 가장 낮은 직급"으로 보여주고, 화면 어딘가에 작게 "기존 설정이 일부 직급에서 달랐습니다 — 저장하면 드롭다운 기준으로 통일됩니다" 같은 안내를 넣으세요.
- 접기/펼치기(아코디언), 저장 버튼, 읽기전용 표시 등 기존 동작은 그대로 유지하세요.

## 하지 말 것
- 이 배치에서 다른 미완성 기능(EDI856, VAT, 캐리어라우터, trade파이프라인, MBO, branches 500 조사)은 건드리지 마세요.
- `isCompanyWideScope()`, `checkWritePermission()`, `getEffectivePermissionBreakdown()`의 기존 판정 결과는 바뀌면 안 됩니다.
- 이사 이상/master가 `currentViewBranchId`로 지점을 선택해서 보는 기존 UX는 절대 건드리지 마세요.
- MBO 페이지는 이번에도 건드리지 마세요.
- `--no-verify` 쓰지 마세요. 커밋하지 마세요.

## 검증
1. `npx tsc --noEmit`, `npx eslint --max-warnings=0`.
2. `npm run build` 통과.
3. 사번 미등록 직원의 사번으로 시도하면 `NOT_FOUND`, PIN 미등록 직원이면 `NO_PIN_SET`, 틀린 PIN이면 `INVALID_PIN`으로 각각 정확히 막히는지 코드로 확인.
4. 올바른 사번+PIN 조합이면 정상 통과하는지 확인.
5. `routing-move/route.ts`가 실제로 삭제됐는지, 그 라우트를 참조하는 곳이 없는지 grep 재확인.
6. PIN 설정 API가 본인 문서만 수정 가능한지 확인.
7. `canManageEmployeeId` 커스텀권한이 없고 이사 미만인 사용자는 사번 수정이 서버에서 막히는지 확인.
8. 드롭다운으로 저장한 매트릭스가 기존 `RankPermissionMatrix` 타입 그대로 `PUT`에 전달되는지, 임계값 이상/미만 계산이 정확한지 확인.
9. 결과 보고: 변경/신규/삭제된 파일 목록과 각각 무엇이 바뀌었는지 요약.
