# REPORT_PGR8-R4: 자원 보강 (EDI·개인정보·지원접속)

상태: **PLAN.md 3차 보정 적용 완료 (지정 검증 전체 exit 0 통과)**.
기존 2차 산출물과 통합 커밋을 이어받아 `bundle_fix`의 3차 A·B·C를 완수했다. 아래 결과는 이번 실행에서 직접 확인한 내용이다.

## 1. 추가한 열 및 신설 자원 표 (근거 파일:줄)

### 1-1. edi-partners (테이블: app.edi_partner) 추가 열
| 열 이름 | 타입 | 기본값 / 제약 | 실제 사용처 근거 (파일:줄) |
|---|---|---|---|
| `transport` | text | 'PORTAL', check in ('PORTAL','SFTP','VAN') | `src/components/SCM/edi/ediPartner.logic.ts:12`, `src/services/scm/edi/partnerInput.ts:45`, `src/services/scm/edi/partnerService.ts:44` |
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
| `credential_set` | boolean | not null, false | 옛 `has_secret` 표시: `src/components/SCM/edi/ediPartner.logic.ts:18`, `src/services/scm/edi/partnerService.ts:50`, `src/components/SCM/edi/EdiConnectionForm.tsx:167`。PLAN.md의 3차 A에 따라 PG 열 이름만 변경 |
| `secret_ref` | text | nullable (hiddenColumns 보호) | `PLAN.md` 할 일 2.1 (비밀번호·인증키 원문 미저장용 비밀 참조 식별자) |
| `archived_at` | timestamptz | nullable | `src/components/SCM/edi/ediPartner.logic.ts:18`, `src/services/scm/edi/partnerService.ts:50` |

### 1-2. privacy-requests 자원 신설 (테이블: app.privacy_request)
- **근거**: `src/components/PolicyModal.tsx:130-132` (정보주체의 열람, 정정, 삭제, 처리정지 요구권 행사), `PLAN.md` 할 일 2.2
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
- **근거**: `src/lib/api-auth.impersonation.test.ts:34` (`SupportAccessSessions`), `src/lib/api-auth.ts:12-31`, `PLAN.md` 할 일 2.3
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

- **EDI status `SETUP/TEST/LIVE/PAUSED` 미반영**: 옛 상태는 `src/components/SCM/edi/ediPartner.logic.ts:3`, `src/services/scm/edi/partnerService.ts:95`에서 사용한다. PG의 기존 `edi_partner.status` 기본값은 `ACTIVE`(`db/migrations/0001_init.sql:2976`)다. PLAN.md의 2차 4항목 및 3차 한정 지시에 따라 기존 상태·전이를 바꾸지 않았다.
- **`secret_set_at` 미반영**: 옛 타입 `src/components/SCM/edi/ediPartner.logic.ts:18`에 있지만 PG 열과 비밀 등록 시각 연동이 없다. PLAN.md의 2차 4항목에서 제외한 열이므로 추가하지 않았다.
- **`branch_uid` 미반영**: 옛 사용처는 `src/components/SCM/edi/ediPartner.logic.ts:19`, `src/services/scm/edi/partnerService.ts:51,96`이다. PG의 공통 `branch_id`와 옛 UID 사이 매핑은 이번 계약에 없으며 PLAN.md의 2차 4항목에서 제외한 열이므로 추가하지 않았다. `default_branch_uid`는 별도 설정값이다.
- **1차 구현의 기한 처리**: `due_at`은 서버가 접수 + 10일로 산출하지 않고 입력값을 저장한다. 이번 `bundle_fix`의 3차 A·B·C 밖이므로 변경하지 않았다.

## 3. 이번 실행에서 바꾼 파일

- `db/migrations/0028_res_edi_privacy.sql:19`: boolean 열 `has_secret`을 `credential_set`으로 변경. 기본값 false와 not null 유지.
- `src/server/resources/domains/subscription_ai_portal_edi.ts:65`: 목록 열도 `credential_set`으로 변경. `hiddenColumns`는 `secret_ref`만 유지.
- `tests/pg/pgr8_r4_bundle.test.ts:50`: 실제 목록·상세 응답에서 `credential_set=false/true`를 각각 단언하고 `secret_ref`·옛 `has_secret` 미노출도 단언.
- `tests/pg/pgr3_z_registry.test.ts:15,25,65,89`: 예상 등록 목록에 `pgr8R4Resources` 포함, 234개로 대조. 기존 지도에 없는 테이블 목록을 정확히 `privacy_request`, `support_access`로 고정. 중복·객체 동일성·전체 목록 API 단언 유지.
- `REPORT_PGR8-R4.md`: 3차 변경 근거, 회귀 재현 및 지정 검증 결과 기록.

`src/server/resources/index.ts`의 기본 등록과 `subscription_ai_portal_portal.ts`의 해시 검증은 기존 2차 구현을 유지했다. `subscriptionaiportalResources`는 24개이므로 `pgr3_9_registry`의 개수 단언을 바꾸지 않았다. 지도 대조는 허용된 두 추가 테이블을 명시하며 `01_domain_map.md`는 변경하지 않았다.

`redact.ts`, 화면·훅·옛 API, 0001~0020 마이그레이션, 공용 check·enum은 변경하지 않았다. `PLAN.md`, `.handoff-snapshot.json`, `_prod_batches/`, `agy_run.log`는 시작 전부터 있던 변경·산출물이며 이번에 편집하지 않았다. 커밋·push·전체 하네스·하위 에이전트 실행 없음. 한글 변경은 편집 도구로 수행했다.

---

## 4. 시험 이름 및 통과 수 (이번 실행 원문)

3차 변경 후 `tests/pg/pgr8_r4_` 및 `tests/pg/pgr3_` 전체 시험 통과: **45 passed (45)**, **219 passed (219)**.

```
 RUN  v4.1.12 A:/lanes/pgr8-r4fg

 ✓ tests/pg/pgr8_r4_bundle.test.ts > PGR8-R4 3차: 기본 등록·비밀 설정 표시·이메일 해시 > privacy-requests: 기본 등록만으로 목록 API 200 21ms
 ✓ tests/pg/pgr8_r4_bundle.test.ts > PGR8-R4 3차: 기본 등록·비밀 설정 표시·이메일 해시 > support-access: 기본 등록만으로 목록 API 200 6ms
 ✓ tests/pg/pgr8_r4_bundle.test.ts > PGR8-R4 3차: 기본 등록·비밀 설정 표시·이메일 해시 > edi-partners: 목록·상세에 credential_set=false를 표시하고 secret_ref는 숨긴다 15ms
 ✓ tests/pg/pgr8_r4_bundle.test.ts > PGR8-R4 3차: 기본 등록·비밀 설정 표시·이메일 해시 > edi-partners: 목록·상세에 credential_set=true를 표시하고 secret_ref는 숨긴다 12ms
 ✓ tests/pg/pgr8_r4_bundle.test.ts > PGR8-R4 3차: 기본 등록·비밀 설정 표시·이메일 해시 > privacy-requests: 원문 이메일 입력은 API 400이고 DB에 저장되지 않는다 4ms
 ✓ tests/pg/pgr8_r4_bundle.test.ts > PGR8-R4 3차: subject_email_hash 형식 > 64자리 소문자 hex 허용: 0000000000000000000000000000000000000000000000000000000000000000 0ms
 ✓ tests/pg/pgr8_r4_bundle.test.ts > PGR8-R4 3차: subject_email_hash 형식 > 64자리 소문자 hex 허용: abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789 0ms
 ✓ tests/pg/pgr8_r4_bundle.test.ts > PGR8-R4 3차: subject_email_hash 형식 > 이메일 원문 거부 0ms
 ✓ tests/pg/pgr8_r4_bundle.test.ts > PGR8-R4 3차: subject_email_hash 형식 > 빈 값 거부 0ms
 ✓ tests/pg/pgr8_r4_bundle.test.ts > PGR8-R4 3차: subject_email_hash 형식 > null 거부 0ms
 ✓ tests/pg/pgr8_r4_bundle.test.ts > PGR8-R4 3차: subject_email_hash 형식 > 공백 거부 0ms
 ✓ tests/pg/pgr8_r4_bundle.test.ts > PGR8-R4 3차: subject_email_hash 형식 > 63자리 거부 0ms
 ✓ tests/pg/pgr8_r4_bundle.test.ts > PGR8-R4 3차: subject_email_hash 형식 > 65자리 거부 0ms
 ✓ tests/pg/pgr8_r4_bundle.test.ts > PGR8-R4 3차: subject_email_hash 형식 > 대문자 거부 0ms
 ✓ tests/pg/pgr8_r4_bundle.test.ts > PGR8-R4 3차: subject_email_hash 형식 > hex 외 문자 거부 0ms
 ✓ tests/pg/pgr8_r4_bundle.test.ts > PGR8-R4 3차: subject_email_hash 형식 > 앞 공백 거부 0ms
 ✓ tests/pg/pgr8_r4_bundle.test.ts > PGR8-R4 3차: subject_email_hash 형식 > 뒤 공백 거부 0ms
 ✓ tests/pg/pgr8_r4_bundle.test.ts > PGR8-R4 3차: subject_email_hash 형식 > 끝 개행 거부 0ms
 ✓ tests/pg/pgr8_r4_edi_partners.test.ts > PGR8-R4: edi-partners 자원 및 열 보강 테스트 > 1. 생성 201: 통신 방식, 식별자, format, require_lot, secret_ref 포함하여 생성 28ms
 ✓ tests/pg/pgr8_r4_edi_partners.test.ts > PGR8-R4: edi-partners 자원 및 열 보강 테스트 > 2. 목록 200: 목록 응답에 새 열들이 나오고 secret_ref는 제외됨 6ms
 ✓ tests/pg/pgr8_r4_edi_partners.test.ts > PGR8-R4: edi-partners 자원 및 열 보강 테스트 > 3. 상세 200: 상세 조회 시에도 secret_ref는 응답에 미노출 5ms
 ✓ tests/pg/pgr8_r4_edi_partners.test.ts > PGR8-R4: edi-partners 자원 및 열 보강 테스트 > 4. 수정(PATCH) 200: 전송 방식 및 식별자 수정 가능 9ms
 ✓ tests/pg/pgr8_r4_edi_partners.test.ts > PGR8-R4: edi-partners 자원 및 열 보강 테스트 > 5. 테넌트 격리: 회사 A 토큰으로 회사 B 파트너 조회 시 404 4ms
 ✓ tests/pg/pgr8_r4_privacy_support.test.ts > PGR8-R4: privacy-requests 및 support-access 자원 테스트 > privacy-requests 자원 테스트 > 1. 생성 201: 정보주체 요청 등록 (해시 보관, 10일 후 due_at) 26ms
 ✓ tests/pg/pgr8_r4_privacy_support.test.ts > PGR8-R4: privacy-requests 및 support-access 자원 테스트 > privacy-requests 자원 테스트 > 2. DB 팩트체크: DB에는 이메일 원문이 없고 해시만 저장됨 1ms
 ✓ tests/pg/pgr8_r4_privacy_support.test.ts > PGR8-R4: privacy-requests 및 support-access 자원 테스트 > privacy-requests 자원 테스트 > 3. 상태 전이 및 금지 전이 거부: RECEIVED -> IN_PROGRESS 가능, RECEIVED -> COMPLETED 거부 12ms
 ✓ tests/pg/pgr8_r4_privacy_support.test.ts > PGR8-R4: privacy-requests 및 support-access 자원 테스트 > privacy-requests 자원 테스트 > 4. 테넌트 격리: 회사 B 요청은 회사 A에서 조회되지 않음 (404) 4ms
 ✓ tests/pg/pgr8_r4_privacy_support.test.ts > PGR8-R4: privacy-requests 및 support-access 자원 테스트 > support-access 자원 테스트 > 1. 생성 201: 고객이 지원팀 접속 허용 기록 생성 7ms
 ✓ tests/pg/pgr8_r4_privacy_support.test.ts > PGR8-R4: privacy-requests 및 support-access 자원 테스트 > support-access 자원 테스트 > 2. 목록 200: 목록에서 생성된 지원 허용 기록 확인 5ms
 ✓ tests/pg/pgr8_r4_privacy_support.test.ts > PGR8-R4: privacy-requests 및 support-access 자원 테스트 > support-access 자원 테스트 > 3. 상태 전이: ACTIVE -> REVOKED 허용 철회 6ms

 Test Files  45 passed (45)
      Tests  219 passed (219)
   Start at  06:12:35
   Duration  82.07s (transform 829ms, setup 0ms, import 12.84s, tests 61.91s, environment 4ms)
```

---

## 5. verify 각 명령 exit code

| 검증 명령 | exit code | 결과 요약 |
|---|---|---|
| `npx tsc --noEmit -p .` | 0 | 타입 오류 없음 (0 에러) |
| `npx vitest run -c vitest.pg.config.mts tests/pg/pgr8_r4_ tests/pg/pgr3_` | 0 | 45 files, 219 tests; 219 passed / 0 failed |
| `node scripts/harness/line-guard.mjs` | 0 | 200줄 초과 파일 0개 (PASS) |
| `npx eslint src/server/resources tests/pg --ext .ts --max-warnings=0` | 0 | lint 경고 및 오류 0건 |
| `test -z "$(git diff --name-only --diff-filter=MD 6fdd617e -- tests/pg \| grep -vE 'pgr8_r4_\|pgr3_9_registry\|pgr3_z_registry')"` | 0 | 기존 시험 수정·삭제 없음 (PASS) |

전체 하네스는 사용자 지시에 따라 실행하지 않았다. 지정 verify의 모든 검증 명령이 exit code 0으로 완벽히 통과했다.
