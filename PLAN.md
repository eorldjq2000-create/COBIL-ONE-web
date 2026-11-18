---
intent: 서버 권한 판정(TS can)과 화면 권한 요약을 DB app.can 과 같은 규칙(admin=전부, manage=읽기·쓰기 묶음)으로 맞춘다
risk: medium
base: 114058bf
owns:
  - src/lib/authz/actionMatches.ts
  - src/lib/authz/actionMatches.test.ts
  - src/server/authz/can.ts
  - src/lib/v2/profilePermissions.ts
  - src/lib/v2/profilePermissions.test.ts
  - tests/pg/can.test.ts
owns_source: "클로드 조사(rebuild/pgr35-all): `git grep -n \"action === '*'\" -- src` 의 판정 두 곳(src/server/authz/can.ts:85, src/lib/v2/profilePermissions.ts:33)과 각각의 시험(tests/pg/can.test.ts, src/lib/v2/profilePermissions.test.ts), 새 공통 함수와 그 시험."
tests_checked:
  - tests/pg/pgr2a_approvals.test.ts
  - tests/pg/pgr2a_end.test.ts
  - tests/pg/pgr2a_read_authz.test.ts
  - tests/pg/pgr2a_read_core.test.ts
  - tests/pg/pgr2a_sessions_core.test.ts
  - tests/pg/pgr2a_sessions_race.test.ts
  - tests/pg/pgr44_access_log_review.test.ts
  - tests/pg/pgr47_impersonation_sessions_list.test.ts
verify: npx tsc --noEmit -p . && npx vitest run src/lib/authz src/lib/v2/profilePermissions.test.ts && npx vitest run -c vitest.pg.config.mts tests/pg/can.test.ts tests/pg/pgr2a_approvals.test.ts tests/pg/pgr2a_end.test.ts tests/pg/pgr2a_read_authz.test.ts tests/pg/pgr2a_read_core.test.ts tests/pg/pgr2a_sessions_core.test.ts tests/pg/pgr2a_sessions_race.test.ts tests/pg/pgr44_access_log_review.test.ts tests/pg/pgr47_impersonation_sessions_list.test.ts && node scripts/harness/line-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR104-CANALIGN — 권한 행위 판정 규칙 하나로

## 확정 사실

- DB `app.can`(db/migrations/0002_hardening.sql:51-55): grant.action 이 `'*'` 또는 `'admin'` 이면 모든 행위, 같은 이름이면 그 행위, `'manage'` 이면 manage·read·write·create·update·delete·grant·revoke·set·cancel.
- TS `can`(src/server/authz/can.ts:85): `const actionMatch = grant.action === '*' || grant.action.toLowerCase() === action.toLowerCase();` — admin·manage 포함 관계가 없다. v2 라우트는 모두 이 TS 판정을 쓴다(src/server/http/defineRoute.ts:94-100).
- 화면 요약 `hasProfileGrant`(src/lib/v2/profilePermissions.ts:31-34): `grant.action === '*' || grant.action === action` — 역시 포함 관계가 없다. 그래서 manage 권한만 가진 사람의 canViewHR(read 만 찾음, :39-41)이 false 로 나온다.
- 지금 운영 데이터에는 `*`/`*` 행(회사 생성자, db/migrations/0034_w4_foundation.sql:131)만 있어 이 변경으로 바로 바뀌는 사용자는 없다. 다음 계약(직원 권한 저장)이 manage 를 부여하기 전에 맞춰 두는 것이다.
- v2 라우트가 요구하는 action 값은 read·update·create·approve·manage·cancel 뿐이다(`git grep "action: '" -- src/app/api/v2`). grant·revoke 를 요구하는 라우트는 없다.
- manage 권한을 심는 기존 pg 시험(tests_checked)은 manage 보유자가 다른 행위에서 403 을 받는 것을 기대하지 않는다(pgr44 는 manage 행을 취소한 뒤 manage 요청 403, pgr47 은 권한 없는 회원 403).

## 결정

- 새 순수 함수 하나로 두 곳이 같은 규칙을 쓴다. TS 쪽은 DB 보다 한 가지 좁다: **manage 는 grant·revoke 를 포함하지 않는다**(권한 위임은 manage 만으로 열리지 않게 — 적대 검수 A:/lanes/_rv/pgr103_review.txt 5번). approve 는 DB 와 같이 manage 에 포함되지 않는다.

## 할 일 (이 순서대로)

### 1. 실패하는 시험 먼저 — 새 파일 `src/lib/authz/actionMatches.test.ts`

`import { grantActionCovers } from './actionMatches';` 그리고 `it.each` 표 하나로 아래 행을 전부 단언한다(형식: [grantAction, requested, 기대값]).

| grantAction | requested | 기대 |
|---|---|---|
| `*` | read | true |
| `*` | grant | true |
| admin | delete | true |
| admin | approve | true |
| ADMIN | read | true |
| manage | manage | true |
| manage | read | true |
| manage | write | true |
| manage | create | true |
| manage | update | true |
| manage | delete | true |
| manage | set | true |
| manage | cancel | true |
| manage | CANCEL | true |
| manage | approve | false |
| manage | grant | false |
| manage | revoke | false |
| manage | export | false |
| read | read | true |
| READ | read | true |
| read | create | false |
| write | create | false |
| create | read | false |
| approve | read | false |
| (빈 문자열 '') | read | false |

시험 이름: `'grantActionCovers 는 DB app.can 과 같은 포함 관계를 따르되 manage 는 grant·revoke 를 포함하지 않는다'`.

### 2. 새 파일 `src/lib/authz/actionMatches.ts`

```ts
// DB app.can(db/migrations/0002_hardening.sql:51-55)과 같은 행위 포함 규칙. 단 manage 는 grant·revoke 를 포함하지 않는다.
const MANAGE_COVERS = new Set(['manage', 'read', 'write', 'create', 'update', 'delete', 'set', 'cancel']);

export function grantActionCovers(grantAction: string, requested: string): boolean {
  const granted = grantAction.toLowerCase();
  const wanted = requested.toLowerCase();
  if (granted === '') return false;
  if (granted === '*' || granted === 'admin') return true;
  if (granted === wanted) return true;
  return granted === 'manage' && MANAGE_COVERS.has(wanted);
}
```

이 파일에는 'use client'·'server-only' 를 붙이지 않는다(서버·화면 양쪽이 import 한다). 외부 import 0개.

### 3. `src/server/authz/can.ts`

- 맨 위 import 줄들 아래에 `import { grantActionCovers } from '@/lib/authz/actionMatches';` 를 추가한다.
- :84-85 두 줄을 아래 두 줄로 바꾼다:
  ```ts
      // Action matching follows DB app.can (src/lib/authz/actionMatches.ts)
      const actionMatch = grantActionCovers(grant.action, action);
  ```
- :86-88 resourceMatch 와 그 아래 범위 판정은 한 글자도 바꾸지 않는다.

### 4. `src/lib/v2/profilePermissions.ts`

- 맨 위 import 줄 아래에 `import { grantActionCovers } from '@/lib/authz/actionMatches';` 추가.
- :31-34 `hasProfileGrant` 본문을 아래로 바꾼다(자원 비교는 그대로):
  ```ts
  export function hasProfileGrant(grants: ProfilePermission[], action: string, resource: string): boolean {
    return grants.some(grant => (grant.resource === '*' || grant.resource === resource) &&
      grantActionCovers(grant.action, action));
  }
  ```
- `summarizePermissions`(:36-46)·`isCompanyMaster`(:48-50)·`profileNeedsMfa` 는 바꾸지 않는다. isCompanyMaster 는 계속 `grant.action === '*'` 만 회사 주인으로 본다(admin 은 주인이 아니다).

### 5. `src/lib/v2/profilePermissions.test.ts` — 기존 4개 시험 아래에 2개 추가

- `'manage 권한은 같은 자원의 조회와 쓰기를 모두 켠다'`: permissions `[{ resource: 'employee', action: 'manage', scope: 'COMPANY', scopeId: null }]` → `summarizePermissions` 결과 `toMatchObject({ canViewHR: true, canWriteHR: true, canManageEmployeeId: true, canViewFinance: false })`, `isCompanyMaster` false.
- `'admin 권한은 모든 행위를 켜지만 회사 주인은 아니다'`: permissions `[{ resource: 'sales_order', action: 'admin', scope: 'COMPANY', scopeId: null }]` → `toMatchObject({ canViewOrders: true, canApproveOrders: true, canViewSales: true, canWriteSales: true, canViewHR: false })`, `isCompanyMaster` false.

### 6. `tests/pg/can.test.ts` — 마지막 `});`(:134) 바로 앞에 시험 3개 추가

기존 `actor`·`companyA`·`companyB`·`memberId` 를 그대로 쓴다. 각 grant 는 `company_id: companyA, member_id: memberId, scope_type: 'COMPANY', scope_id: null, valid_from: new Date(Date.now() - 60000), valid_to: null`(셋째 시험만 company_id companyB).

- `'manage 권한은 read·create·cancel 을 허용하고 approve·grant 는 거부한다'`: grant action 'manage', resource_type 'journal_entry'. resource `{ type: 'journal_entry', companyId: companyA }`. `can(actor,'read',…)` true, `'create'` true, `'cancel'` true, `'approve'` false, `'grant'` false.
- `'admin 권한은 같은 자원의 모든 행위를 허용하고 다른 자원은 거부한다'`: grant action 'admin', resource_type 'sales_order'. `'approve'` true, `'delete'` true, 자원 `{ type: 'purchase_order', companyId: companyA }` 의 `'read'` false.
- `'다른 회사의 manage 권한은 쓰이지 않는다'`: grant company_id companyB, action 'manage', resource_type 'journal_entry' → `can(actor,'read',{ type:'journal_entry', companyId: companyA }, …)` false.

### 7. verify 를 포그라운드로 돌리고 통과하면 커밋

커밋 메시지: `PGR104-CANALIGN: 권한 행위 판정을 DB app.can 규칙으로 통일(manage 는 grant·revoke 제외)`. REPORT_PGR104-CANALIGN.md 에 바꾼 줄과 verify 결과 끝 10줄을 적는다.

## 금지

- `db/migrations/**` 를 고치지 않는다(DB 함수는 그대로 둔다). 새 마이그레이션도 만들지 않는다.
- src/server/authz/can.ts:86-115 의 자원·범위(COMPANY/BRANCH/…)·유효기간·취소 판정을 바꾸지 않는다.
- src/lib/v2/profilePermissions.ts:5-23 의 `resources` 표와 :36-60 의 summarizePermissions·isCompanyMaster·profileNeedsMfa 본문을 바꾸지 않는다. 자원 이름 정리는 다음 계약이다.
- manage 포함 목록에 grant·revoke·approve·export 를 넣지 않는다.
- tests_checked 에 적은 pg 시험 파일을 고치지 않는다. 그 시험이 실패하면 고친 척하지 말고 실패한 시험 이름과 단언을 REPORT 에 적고 멈춘다.
- 기존 시험의 단언을 지우거나 기대값을 바꾸지 않는다. it.skip·it.todo 금지.
- src/server/http/defineRoute.ts, src/server/analytics/authz.ts, src/server/engines/approval/documentAccess.ts 를 고치지 않는다(can 의 시그니처가 그대로라 호출부는 바뀔 게 없다).
