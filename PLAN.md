---
intent: PGR8-R4 — 자원 보강(EDI·개인정보·지원접속). 화면 연결 1차(PGR6 UI1~6)에서 화면이 쓰는 필드가 v2 범용 자원에 없거나(지어낸 필드로 메운 사고가 있었다) 자원이 readOnly·부재여서 보류된 화면을 풀기 위해, 옛 화면이 실제로 쓰는 필드를 대조해 자원·열을 보강한다.
risk: medium
owns:
  - src/server/resources/domains/subscription_ai_portal.ts
  - src/server/resources/domains/subscription_ai_portal_edi.ts
  - src/server/resources/domains/subscription_ai_portal_portal.ts
  - db/migrations/0028_res_edi_privacy.sql
  - tests/pg/pgr8_r4_*.test.ts
  - tests/pg/fixtures/pgr8_r4_*.ts
  - REPORT_PGR8-R4.md
  - src/server/resources/index.ts (defaultResources 에 pgr8R4Resources 한 줄만)
  - tests/pg/pgr3_9_registry.test.ts (자원 개수 단언만)
  - tests/pg/pgr3_z_registry.test.ts (등록 자원 수·미등록 목록·도메인 지도 대조 단언만)
  - docs/design/pg-rebuild/01_domain_map.md (privacy_request·support_access 행만, 시험이 요구할 때)
owns_source: 클로드 확인(11-08 01:35, rebuild/pgr2-int 7b17d13c) — 보류 사유 분류는 서브에이전트 검수(A:/lanes/_review_ui/ 로그, 각 레인 A:/lanes/pgr6-ui1~6/REPORT_PGR6-UI*.md 의 보류 표). 자원 정의 파일은 src/server/resources/domains/ 아래 — 위 owns 파일 이름이 실제와 다르면 같은 자원이 정의된 실제 파일로 바꿔 쓰고 REPORT 에 적어라(다른 R 계약과 겹치는 파일이면 고치지 말고 REPORT 에 남긴다). 마이그레이션 번호는 0028 고정(다른 계약이 0021~0029 를 나눠 쓴다). 마지막 기존 마이그레이션은 0020.
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/pgr8_r4_ tests/pg/pgr3_ && node scripts/harness/line-guard.mjs && npx eslint src/server/resources tests/pg --ext .ts --max-warnings=0 && test -z "$(git diff --name-only --diff-filter=MD 6fdd617e -- tests/pg | grep -vE 'pgr8_r4_|pgr3_9_registry|pgr3_z_registry')"
attempt: 3
prior_failure:
  - 2차: has_secret 을 hiddenColumns 에서 뺐지만 redact.ts 의 SENSITIVE_KEY_REGEX(secret 포함 이름)가 응답에서 지워 화면 표시 여전히 불가 / 신규 자원 2개 등록으로 pgr3_z_registry 의 등록 수(232)·미등록 목록 단언이 깨진 채 남음.
  - 1차 검수 조건부 불합격: privacy-requests·support-access 를 pgr8R4Resources 로 따로 내보내기만 해서 defaultResources 에 없어 실제 API 에 안 뜸 / edi-partners hiddenColumns 에 has_secret 이 들어가 옛 화면의 "비밀값 설정됨" 표시 불가.
bundle_fix: |
  2차 할 일(이것만):
  1. src/server/resources/index.ts 의 defaultResources 에 pgr8R4Resources 를 한 줄로 넣는다. pgr3_9_registry.test.ts:95 근처의 자원 개수(24 등) 단언이 깨지면 그 숫자만 새 개수로(다른 단언 금지).
  2. edi-partners hiddenColumns 에서 has_secret 을 빼고 secret_ref 만 숨긴다.
  3. privacy-requests.subject_email_hash 에 64자리 소문자 hex 형식 검증(zod regex) + 원문 이메일을 넣으면 400 시험.
  4. REPORT 의 "못 한 것"에 edi status(SETUP/TEST/LIVE/PAUSED)·secret_set_at·branch_uid 미반영과 이유를 적는다(이번에 추가하지 않는다).
  3차 할 일(이것만, 나머지는 이미 합격):
  A. edi 의 has_secret 열 이름을 credential_set(boolean) 으로 바꾼다(0028 에서, 시험·REPORT 도). redact.ts 는 고치지 마라(보안 공용 파일). 이름에 secret·token·key·password 가 들어가지 않게. 이 상태로 목록·상세 응답에 credential_set 이 나오고 secret_ref 는 안 나오는지 pgr8_r4_bundle 시험이 단언해야 한다.
  B. pgr3_z_registry 의 등록 자원 수·미등록 목록을 privacy_request·support_access 반영으로 고친다(그 숫자·목록만). 도메인 지도 대조가 요구하면 01_domain_map.md 에 두 행만.
  C. 이 레인은 통합 브랜치(0481302b)를 합쳐 pgr3_4·pgr3_6 기존 실패가 사라졌다. verify 전체 exit 0 이어야 끝.
open:
  - none
---

포그라운드로만(시험을 백그라운드로 띄우고 기다리지 마라). 하위 에이전트 금지. 커밋·push 금지(클로드가 검수 후 커밋). BOM 없이. 한글은 편집 도구로. 파일당 200줄 이하. 기존 시험 수정 금지. 0001~0020 마이그레이션 수정 금지(새 열은 0028_res_edi_privacy.sql 에서 alter). **여러 레인이 같이 쓰는 check 제약·enum 을 다시 정의하지 마라. 화면 코드(src/app/**, src/components/**)는 고치지 마라.**

## 원칙 (클로드 확정)
- **필드를 지어내지 마라.** 추가하는 열마다 옛 화면·훅·옛 API 의 실제 사용처(파일:줄)를 REPORT 에 근거로 적는다. 근거 없는 열은 추가하지 않는다.
- 거래처명·품목명 같은 **표시용 이름은 자원에 넣지 마라** — 화면이 parties·items 목록을 따로 읽어 맞춘다.
- 금액은 bigint 원(_krw), 비율·점수는 numeric. 개인정보·비밀 값은 원문 저장 금지(해시·secret_ref).
- 새 자원은 기존 자원 정의 형식(createSchema·updateSchema·listColumns·filters·transitions·readOnly·hiddenColumns)을 그대로 따르고, pgr3_* 레지스트리 전수 시험이 계속 통과해야 한다.

## 할 일 1 (먼저): 새 열·자원마다 실패하는 시험을 먼저 쓴다(tests/pg/pgr8_r4_*.test.ts): 생성→목록 응답에 새 열이 나옴 / 다른 회사 데이터 안 보임 / 금지 전이·readOnly 위반 거부 / 비밀·개인정보 원문 미저장.

## 할 일 2
1. edi-partners: 옛 src/hooks/scm/useEdiPartners.ts·src/components/SCM/edi/** 가 쓰는 17개 필드와 대조해 없는 것만 열로 추가(통신 방식·식별자·연락처 등). 비밀번호·인증키 같은 비밀 값은 열로 넣지 말고 secret_ref(text) 하나로.
2. privacy-requests 자원 신설: 정보주체 요청(request_type ACCESS/CORRECTION/DELETION/SUSPENSION, subject_email 해시, received_at, due_at(접수+10일), status, handled_by). 이메일 원문 저장 금지(해시만).
3. support-access 자원 신설: 고객이 지원팀 접속을 허용하는 기록(granted_by, granted_at, expires_at, scope READ_ONLY/FULL, revoked_at). 실제 대리접속은 기존 impersonation 흐름을 쓴다 — 이 자원은 허용 기록만.

## REPORT_PGR8-R4.md
추가한 열·자원 표(근거 파일:줄), 못 한 것과 이유, 시험 이름·통과 수(원문), verify 각 명령 exit code.
