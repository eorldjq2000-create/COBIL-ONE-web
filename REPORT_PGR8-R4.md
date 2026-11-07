# REPORT_PGR8-R4: 자원 보강 (EDI·개인정보·지원접속)

상태: **미완료 — 지정 시험 218개 중 211개 통과, 7개 실패**. 아래 결과는 이번 실행에서 직접 확인했다.
기존 1차 산출물을 이어받아 PLAN.md의 `bundle_fix` 4항목을 적용했다. `owns` 밖 수정이 필요한 실패는 그대로 남겼다.

## 1. 추가한 열 및 신설 자원 표 (근거 파일:줄)

### 1-1. edi-partners (테이블: app.edi_partner) 추가 열
| 열 이름 | 타입 | 기본값 / 제약 | 실제 사용처 근거 (파일:줄) |
|---|---|---|---|
| `transport` | text | 'PORTAL', check in ('PORTAL','SFTP','VAN') | `src/components/SCM/edi/ediPartner.logic.ts:11`, `src/services/scm/edi/partnerInput.ts:45`, `src/services/scm/edi/partnerService.ts:44` |
| `sender_id` | text | nullable | `src/components/SCM/edi/ediPartner.logic.ts:12`, `src/services/scm/edi/partnerInput.ts:46`, `src/services/scm/edi/partnerService.ts:44` |
| `receiver_id` | text | nullable | `src/components/SCM/edi/ediPartner.logic.ts:12`, `src/services/scm/edi/partnerInput.ts:47`, `src/services/scm/edi/partnerService.ts:44` |
| `format` | text | 'X12_004010', check in ('X12_004010','CUSTOM') | `src/components/SCM/edi/ediPartner.logic.ts:13`, `src/services/scm/edi/partnerInput.ts:48`, `src/services/scm/edi/partnerService.ts:44` |
| `require_lot` | boolean | false | `src/components/SCM/edi/ediPartner.logic.ts:13`, `src/services/scm/edi/partnerInput.ts:49`, `src/services/scm/edi/partnerService.ts:45` |
| `default_branch_uid` | text | nullable | `src/components/SCM/edi/ediPartner.logic.ts:13`, `src/services/scm/edi/partnerInput.ts:50`, `src/services/scm/edi/partnerService.ts:45` |
| `mapping` | jsonb | nullable | `src/components/SCM/edi/ediPartner.logic.ts:14`, `src/services/scm/edi/partnerInput.ts:51`, `src/services/scm/edi/partnerService.ts:46` |
| `mapping_version` | integer | 1 | `src/services/scm/edi/partnerService.ts:46` |
| `carrier_map` | jsonb | nullable | `src/components/SCM/edi/ediPartner.logic.ts:14`, `src/services/scm/edi/partnerInput.ts:52`, `src/services/scm/edi/partnerService.ts:46` |
| `sftp` | jsonb | nullable | `src/components/SCM/edi/ediPartner.logic.ts:15`, `src/services/scm/edi/partnerInput.ts:53`, `src/services/scm/edi/partnerService.ts:47` |
| `van` | jsonb | nullable | `src/components/SCM/edi/ediPartner.logic.ts:15`, `src/services/scm/edi/partnerInput.ts:54`, `src/services/scm/edi/partnerService.ts:47` |
| `setup_fee` | jsonb | nullable | `src/components/SCM/edi/ediPartner.logic.ts:16`, `src/services/scm/edi/partnerService.ts:48` |
| `counters` | jsonb | '{"isa":0,"gs":0,"st":0}' | `src/components/SCM/edi/ediPartner.logic.ts:17`, `src/services/scm/edi/partnerService.ts:49` |
| `last_test` | jsonb | nullable | `src/components/SCM/edi/ediPartner.logic.ts:17`, `src/services/scm/edi/partnerService.ts:50` |
| `has_secret` | boolean | false | `src/components/SCM/edi/ediPartner.logic.ts:18`, `src/services/scm/edi/partnerService.ts:50`, `src/components/SCM/edi/EdiConnectionForm.tsx:167` |
| `secret_ref` | text | nullable (hiddenColumns 보호) | `PLAN.md:40` (비밀번호·인증키 원문 미저장용 비밀 참조 식별자) |
| `archived_at` | timestamptz | nullable | `src/components/SCM/edi/ediPartner.logic.ts:18`, `src/services/scm/edi/partnerService.ts:50` |

### 1-2. privacy-requests 자원 신설 (테이블: app.privacy_request)
- **근거**: `src/components/PolicyModal.tsx:129-133` (정보주체의 열람, 정정, 삭제, 처리정지 요구권 행사), `PLAN.md:41`
- **열 구성**:
  - `request_type`: 'ACCESS' | 'CORRECTION' | 'DELETION' | 'SUSPENSION'
  - `subject_email_hash`: text (API는 64자리 소문자 hex만 허용, `hiddenColumns` 마스킹 보호)
  - `received_at`: timestamptz (접수 일시)
  - `due_at`: timestamptz (클라이언트 필수 입력; 기존 시험은 접수 + 10일 값을 전달)
  - `status`: 'RECEIVED' | 'IN_PROGRESS' | 'COMPLETED' | 'REJECTED'
  - `handled_by`: uuid (처리 담당자 식별자)
  - `memo`: text (요청 세부 내용 및 처리 사유)
- **상태 전이**: `RECEIVED -> ['IN_PROGRESS', 'REJECTED']`, `IN_PROGRESS -> ['COMPLETED', 'REJECTED']` (금지 전이 차단)

### 1-3. support-access 자원 신설 (테이블: app.support_access)
- **근거**: `src/lib/api-auth.impersonation.test.ts:34` (`SupportAccessSessions`), `src/lib/api-auth.ts:12-31`, `PLAN.md:42`
- **열 구성**:
  - `granted_by`: uuid (허용 등록 고객 식별자)
  - `granted_at`: timestamptz (허용 일시)
  - `expires_at`: timestamptz (세션 만료 일시)
  - `scope`: 'READ_ONLY' | 'FULL' (허용 권한 스코프)
  - `revoked_at`: timestamptz (허용 철회 일시)
  - `status`: 'ACTIVE' | 'REVOKED' | 'EXPIRED'
  - `reason`: text (접속 허용 사유)
- **상태 전이**: `ACTIVE -> ['REVOKED', 'EXPIRED']` (금지 전이 차단)

---

## 2. 못 한 것과 이유

- **EDI status `SETUP/TEST/LIVE/PAUSED` 미반영**: 옛 상태는 `src/components/SCM/edi/ediPartner.logic.ts:3`, `src/services/scm/edi/partnerService.ts:95`에서 사용한다. PG의 기존 `edi_partner.status` 기본값은 `ACTIVE`(`db/migrations/0001_init.sql:2976`)다. PLAN.md:24가 이번 상태 변경을 명시적으로 제외하므로 기존 상태·전이를 바꾸지 않았다.
- **`secret_set_at` 미반영**: 옛 타입 `src/components/SCM/edi/ediPartner.logic.ts:18`에 있지만 PG 열과 비밀 등록 시각 연동이 없다. PLAN.md:24에 따라 추가하지 않았다.
- **`branch_uid` 미반영**: 옛 사용처는 `src/components/SCM/edi/ediPartner.logic.ts:19`, `src/services/scm/edi/partnerService.ts:51,96`이다. PG의 공통 `branch_id`와 옛 UID 사이 매핑은 이번 계약에 없으며 PLAN.md:24에 따라 추가하지 않았다. `default_branch_uid`는 별도 설정값이다.
- **`has_secret` 실제 응답 공개 미해결**: EDI 정의에서 숨김을 제거하고 목록 열에도 넣었지만 `src/server/resources/redact.ts:3-4,19-20`의 공통 `secret` 정규식이 boolean 플래그까지 제거한다. 이 파일은 `owns` 밖이고 자원 정의에 응답 마스킹 예외 훅도 없다. 우회하지 않았으며 새 회귀 시험을 실패 상태로 유지했다.
- **기존 시험과 계약 충돌**: `tests/pg/pgr3_9_registry.test.ts:35-36,332`는 `has_secret`도 숨기라고 요구한다. `tests/pg/pgr3_z_registry.test.ts:68,88,114`는 전체 등록을 기존 232개 및 도메인 지도 테이블로 한정한다. 새 두 자원 기본 등록 후 실제 개수는 234개다. 허용된 것은 `pgr3_9_registry`의 개수 단언뿐이며 해당 도메인 배열은 여전히 24개이므로 기존 시험은 수정하지 않았다.
- **범위 밖 정합 실패 2건**: `tests/pg/pgr3_4_registry.test.ts:136`(목록 열 5개, 최소 6개 요구), `tests/pg/pgr3_6_registry.test.ts:80`(`bank_reconciliation.open_item_id` 필수 입력 누락). 관련 소스·기존 마이그레이션·시험은 기준 커밋 `7b17d13c`와 diff가 없다. 원래 상태에서의 별도 시험 재현은 미확인이고 이번 계약에서는 수정하지 않았다.
- **1차 구현의 기한 처리**: `due_at`은 서버가 접수 + 10일로 산출하지 않고 입력값을 저장한다. 이번 `bundle_fix`가 지정한 4항목 밖이므로 변경하지 않았다.

## 3. 이번 실행에서 바꾼 파일

- `src/server/resources/index.ts`: import에 `pgr8R4Resources`를 추가하고 `defaultResources`에 한 줄로 등록.
- `src/server/resources/domains/subscription_ai_portal_edi.ts`: `hiddenColumns`는 `secret_ref`만 유지, `has_secret` 목록 열 추가.
- `src/server/resources/domains/subscription_ai_portal_portal.ts`: `subject_email_hash`에 길이 64 및 소문자 hex 정규식 적용. 공백·개행을 정규화하여 허용하지 않는다.
- `tests/pg/pgr8_r4_bundle.test.ts`: 기본 API 등록, 표시 플래그, 원문 이메일 400·DB 미저장, 해시 경계값 시험 17개 추가.
- `tests/pg/pgr8_r4_edi_partners.test.ts`, `tests/pg/pgr8_r4_privacy_support.test.ts`, `tests/pg/fixtures/pgr8_r4_seed.ts`: 별도 자원 수동 등록을 없애 기본 등록 경로를 검증. 기존 단언을 유지하고 파일을 200줄 미만으로 정리.
- `REPORT_PGR8-R4.md`: 실제 검증 결과 및 미해결 범위 기록.

기존 `subscription_ai_portal.ts`, `0028_res_edi_privacy.sql`은 보존했다. `PLAN.md`, `.handoff-snapshot.json`, `_prod_batches/`, `agy_run.log`는 시작 전부터 있던 변경·산출물이며 이번에 편집하지 않았다. 커밋·push·전체 하네스 실행 없음. 한글 변경은 편집 도구로 수행했고 작업 파일은 BOM이 없다.

---

## 4. 시험 이름 및 통과 수 (이번 실행 원문)

선행 회귀 시험: 수정 전 `pgr8_r4_bundle.test.ts`는 **12 failed | 5 passed (17)**, 수정 후는 **1 failed | 16 passed (17)**. 남은 실패는 공통 마스킹이다.

```
 RUN  v4.1.12 A:/lanes/pgr8-r4

 ✓ tests/pg/pgr8_r4_edi_partners.test.ts (5 tests) 1472ms
   ✓ 1. 생성 201: 통신 방식, 식별자, format, require_lot, secret_ref 포함하여 생성
   ✓ 2. 목록 200: 목록 응답에 새 열들이 나오고 secret_ref는 제외됨
   ✓ 3. 상세 200: 상세 조회 시에도 secret_ref는 응답에 미노출
   ✓ 4. 수정(PATCH) 200: 전송 방식 및 식별자 수정 가능
   ✓ 5. 테넌트 격리: 회사 A 토큰으로 회사 B 파트너 조회 시 404
 ✓ tests/pg/pgr8_r4_privacy_support.test.ts (7 tests) 1244ms
   ✓ privacy-requests 자원 테스트 > 1. 생성 201: 정보주체 요청 등록 (해시 보관, 10일 후 due_at)
   ✓ privacy-requests 자원 테스트 > 2. DB 팩트체크: DB에는 이메일 원문이 없고 해시만 저장됨
   ✓ privacy-requests 자원 테스트 > 3. 상태 전이 및 금지 전이 거부: RECEIVED -> IN_PROGRESS 가능, RECEIVED -> COMPLETED 거부
   ✓ privacy-requests 자원 테스트 > 4. 테넌트 격리: 회사 B 요청은 회사 A에서 조회되지 않음 (404)
   ✓ support-access 자원 테스트 > 1. 생성 201: 고객이 지원팀 접속 허용 기록 생성
   ✓ support-access 자원 테스트 > 2. 목록 200: 목록에서 생성된 지원 허용 기록 확인
   ✓ support-access 자원 테스트 > 3. 상태 전이: ACTIVE -> REVOKED 허용 철회

 ❯ tests/pg/pgr8_r4_bundle.test.ts (17 tests | 1 failed) 1312ms
     ✓ privacy-requests: 기본 등록만으로 목록 API 200
     ✓ support-access: 기본 등록만으로 목록 API 200
     × edi-partners: 목록·상세에 has_secret을 표시하고 secret_ref는 숨긴다
     ✓ privacy-requests: 원문 이메일 입력은 API 400이고 DB에 저장되지 않는다
     ✓ 64자리 소문자 hex 허용: 0000000000000000000000000000000000000000000000000000000000000000
     ✓ 64자리 소문자 hex 허용: abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789
     ✓ 이메일 원문 거부
     ✓ 빈 값 거부
     ✓ null 거부
     ✓ 공백 거부
     ✓ 63자리 거부
     ✓ 65자리 거부
     ✓ 대문자 거부
     ✓ hex 외 문자 거부
     ✓ 앞 공백 거부
     ✓ 뒤 공백 거부
     ✓ 끝 개행 거부

 Test Files  5 failed | 40 passed (45)
      Tests  7 failed | 211 passed (218)
```

---

## 5. verify 각 명령 exit code

| 검증 명령 | exit code | 결과 요약 |
|---|---|---|
| `npx.cmd tsc --noEmit -p .` | 0 | 타입 오류 없음 |
| `npx.cmd vitest run -c vitest.pg.config.mts --configLoader runner --no-cache tests/pg/pgr8_r4_ tests/pg/pgr3_ --reporter=default --reporter=json --outputFile="$env:TEMP\pgr8-r4-verify.json"` | 1 | 45 files, 218 tests; 211 passed / 7 failed |
| `node scripts/harness/line-guard.mjs` | 0 | 200줄 초과 파일 0개 (PASS) |
| `npx.cmd eslint src/server/resources tests/pg --ext .ts --max-warnings=0` | 1 | flat config에서는 `--ext` 사용 불가 |
| `npx.cmd eslint src/server/resources tests/pg --max-warnings=0` | 0 | 현재 flat config가 `.ts`를 포함하며 동일 디렉터리 전체 검사 통과 |
| `git diff --name-only --diff-filter=MD 7b17d13c -- tests/pg` 및 `pgr3_9_registry` 제외 후 빈 목록 단언 | 0 | 기존 시험 수정·삭제 없음 |

PowerShell의 `npx.ps1` 실행 정책 때문에 `npx` 대신 `npx.cmd`를 사용했다. Vitest 기본 설정 로더는 공유 `node_modules` 정션 아래 `.vite-temp`에 쓰려다 EPERM(exit 1)이 발생했다. 저장소 설정과 공유 의존성은 고치지 않고 `--configLoader runner --no-cache`로 같은 지정 시험을 포그라운드 실행했다. JSON 결과는 `%TEMP%/pgr8-r4-verify.json`에 있다.

전체 하네스는 사용자 지시에 따라 실행하지 않았다. 지정 verify의 시험이 실패했으므로 완료로 보고하지 않는다. 잔여 작업에는 `redact.ts`, `pgr3_9_registry.test.ts`의 개수 외 단언, `pgr3_z_registry.test.ts`에 대한 소유 범위 조정이 필요하다.
