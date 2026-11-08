---
intent: PGR13-SECFIX3 — 코덱스 적대 검수(A:/lanes/_score/xreview_codex/XREV_CODEX.md F3·F4·F5·F8·F9) 반려를 닫는다. 감사 로그·응답의 민감 열 보호가 이름 패턴(거부 목록)이라 normalized_email 같은 열이 샌다, 송신 정적 검사 범위가 좁다, 공용 송신이 리다이렉트·형식 변형을 놓친다, MFA 성공 경로 단언이 약하다, 로컬 AI 명령창 접근성 위반.
risk: high
bundle: 같은 목표(개인정보·비밀값 의도치 않은 유출 차단) 반려 5건을 한 계약으로 묶음
owns:
  - db/migrations/0033_audit_redaction_registry.sql
  - src/server/resources/redact.ts
  - src/server/resources/types.ts
  - src/server/resources/registry.ts
  - src/server/resources/domains/**
  - src/server/outbound/**
  - tests/pg/aal2_sensitive.test.ts
  - tests/pg/audit_redaction.test.ts
  - tests/pg/sensitive_columns_registry.test.ts
  - src/components/LocalAiCommandPalette.tsx
  - src/components/__tests__/**
  - scripts/harness/direct-fetch-ratchet.mjs
  - scripts/harness/direct-fetch-ratchet.test.mjs
  - scripts/harness/direct-fetch-baseline.json
  - REPORT_PGR13-SECFIX3.md
owns_source: 클로드 확인(11-08 18:50) — 코덱스 XREV_CODEX.md F3(0031_branch_scope.sql:13~15 감사 가림 정규식, redact.ts:15 SENSITIVE_KEY_REGEX, 예 master2_crm.ts normalized_email 은 hiddenColumns 로 응답에선 빠지나 감사엔 남음), F4(src/server/outbound/staticCheck.test.ts:28·36 이 src/server 만 보고 globalThis.fetch 미검출, 옛 src/app/api/finance/cards/codef 등 직접 호출), F5(send.ts:35·87 리다이렉트 후 호스트 재검증 없음, mask.ts:7~11 형식 변형 미검출), F8(aal2_sensitive.test.ts:95~157 AAL2 성공 경로가 "MFA_REQUIRED 아님"만 확인), F9(LocalAiCommandPalette.tsx:125·129·139·147 transition-all·label·aria-label 누락).
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts && npx vitest run src/server && npx vitest run -c vitest.ui.config.mts && node --test scripts/harness/*.test.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/line-guard.mjs && node scripts/check_i18n.js && git diff --quiet HEAD -- db/migrations/0001_init.sql db/migrations/0030_sec_hardening.sql db/migrations/0031_branch_scope.sql db/migrations/0032_perf_indexes.sql
attempt: 2
prior_failure:
  - 1차 뒤 클로드 PG 전체 1062건 중 2건 실패 — ① 새 테이블 app.audit_redaction_registry 에 RLS 미적용(tests/pg/sec_hardening.test.ts 불변식) ② 공용 송신이 모든 호출의 redirect 를 'manual' 로 바꿔, R2 처럼 호출부가 'error'(리다이렉트 금지)를 지정한 경우까지 바뀜(tests/pg/pgr4_h_r2.test.ts).
open:
  - none
---

## 2차 보정 (attempt 2) — 이 절만 하면 된다
시작 전 Postgres 확인. 끝날 때 PG 전체 Test Files·Tests 줄 원문을 REPORT 에.
1. 0033 에서 app.audit_redaction_registry 에 `enable row level security`(정책 없음 = 앱 역할 직접 접근 거부, 읽기는 SECURITY DEFINER 감사 함수만) 그리고 0030 규칙대로 PUBLIC 권한 없음·search_path 고정 유지. 0033 은 아직 통합에 안 들어갔으니 이 파일을 고친다.
2. send.ts: 호출부가 `redirect: 'error'` 를 주면 그대로 유지(리다이렉트 금지가 더 엄격하므로). 호출부가 지정하지 않았거나 'follow' 일 때만 'manual' + 호스트 재검증. pgr4_h_r2.test.ts 는 고치지 마라. 이 규칙의 시험을 send.test.ts 에 추가.
3. PG 전체·서버 시험·tsc 포그라운드. 단언 삭제·완화 금지.

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 기존 시험 단언 삭제·완화 금지. 기존 마이그레이션 수정 금지(새 파일 0033 만). 새 의존성 금지.
먼저 읽을 것: A:/lanes/_score/xreview_codex/XREV_CODEX.md F3·F4·F5·F8·F9, AGENTS.md §0, C:/Users/cs376/.agents/skills/security-best-practices/references/javascript-typescript-nextjs-web-server-security.md, web-interface-guidelines 원칙(라벨·aria·transition-all 금지).
**거부 목록(이름 패턴)으로 끝내지 마라 — 허용 목록 또는 단일 등록부가 원칙이다.**

## 할 일 1번 — 실패하는 시험 먼저
- `tests/pg/sensitive_columns_registry.test.ts`: 모든 리소스 정의의 hiddenColumns(및 암호문·해시 열)가 ① 범용 API 응답에 없고 ② 그 테이블 변경 시 audit_event before/after 에서도 값이 가려진다. crm 리드의 normalized_email 로 지금 실패해야 한다.
- aal2_sensitive.test.ts: AAL2 성공 경로를 **2xx 상태와 응답 형태**로 단언하도록 강화(기존 AAL1 거부 단언 유지).
- outbound 시험: 허용 호스트의 302 가 불허 호스트로 가면 따라가지 않고 예외. 주민번호(하이픈 없음·공백), 전화(공백·점), 카드(공백·하이픈) 변형도 가려짐.

## 할 일
2. **민감 열 단일 등록부**: 리소스 정의의 hiddenColumns 를 기준으로 테이블별 민감 열 목록을 DB 에 등록(0033: 등록 테이블 또는 함수 + record_audit_event 재정의가 이름 패턴 대신 이 등록부로 가림, 정규식은 보조로만). 응답 가림(redact.ts)도 같은 등록부를 쓴다. 등록부와 hiddenColumns 가 어긋나면 시험 실패.
3. **송신**: send.ts 에서 `redirect: 'manual'` 후 Location 호스트를 허용 목록으로 재검증해 최대 N 회만 따라가기. mask.ts 형식 변형 보강. staticCheck 를 src 전체(시험 제외)로 넓히되 옛 코드는 지금 다 못 고치므로 `scripts/harness/direct-fetch-ratchet.mjs`(fetch·globalThis.fetch·axios 등 직접 외부 호출 파일 수 래칫, 기준선 현재 값, 늘면 실패)로 막고 하네스 게이트 등록은 하지 말고 REPORT 에 "등록 필요" 로(하네스 파일은 이 계약 owns 밖).
4. **F9**: LocalAiCommandPalette.tsx 의 transition-all → 필요한 속성만, 검색 입력 label/aria-label·name·autocomplete, 아이콘 버튼 aria-label, 한글 조합 중 Enter 처리(isComposing). 시험 추가.
5. verify 포그라운드(Postgres 기동 확인 후). REPORT: 실패 먼저, 등록부 구조, 바꾼 것, 시험 결과 원문 숫자.
