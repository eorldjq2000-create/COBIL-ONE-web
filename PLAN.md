---
intent: PGR12-EGRESS — 개인정보·비밀값이 의도치 않게 밖으로 나가지 않게 구조로 막는다(사장님 11-08 "보안의 기본"). 새 서버(src/server)의 외부 호출을 공용 송신 함수 하나로 모으고(허용 호스트·개인정보 마스킹·송신 감사), 오류 보고(Sentry)에서 개인정보·인증정보를 지운다.
risk: high
bundle: 외부 송신 통제(공용 함수·호출부 3곳·오류 보고 설정)를 한 계약으로 묶음
owns:
  - src/server/outbound/**
  - src/server/fx/koreaExim.ts
  - src/server/realtime/broadcast.ts
  - src/server/storage/r2.ts
  - src/server/fx/**/*.test.ts
  - src/server/realtime/**/*.test.ts
  - src/server/storage/**/*.test.ts
  - tests/pg/**/*broadcast*.test.ts
  - tests/pg/**/*r2*.test.ts
  - tests/pg/**/*fx*.test.ts
  - sentry.client.config.ts
  - sentry.server.config.ts
  - sentry.edge.config.ts
  - src/instrumentation.ts
  - src/instrumentation-client.ts
  - REPORT_PGR12-EGRESS.md
owns_source: 클로드 확인(11-08 17:00) — git grep 으로 src/server 의 외부 fetch 는 fx/koreaExim.ts:62, realtime/broadcast.ts:37, storage/r2.ts:33 세 곳. sentry.client·server·edge.config.ts 와 src/instrumentation*.ts 에 sendDefaultPii·beforeSend 설정 없음(grep 0건). 기존 시험 중 이 세 모듈을 목으로 부르는 것이 있으면 함께 고쳐야 하므로 해당 시험 경로를 owns 에 glob 으로 포함. 규칙 근거 AGENTS.md §0, .agents/rules/common-security.md §12.
verify: npx tsc --noEmit -p . && npx vitest run src/server && npx vitest run -c vitest.pg.config.mts && node scripts/harness/line-guard.mjs && node scripts/harness/secret-guard.mjs && git diff --quiet HEAD -- db scripts src/lib src/app
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 시험은 포그라운드로. 커밋하지 마라(클로드가 검수 후 커밋). BOM 없이.
먼저 읽을 것: AGENTS.md §0, .agents/rules/common-security.md §12, C:/Users/cs376/.agents/skills/workers-best-practices/SKILL.md(Workers 에서 도는 코드라 전역 상태 누출 금지), C:/Users/cs376/.agents/skills/security-best-practices/references/javascript-typescript-nextjs-web-server-security.md.
**옛 구조 src/lib·src/app 은 이번 범위 밖(수정 금지)** — 옛 코드는 화면 이전 때 지워진다. 새 서버 src/server 와 오류 보고 설정만.
**새 의존성 추가 금지.** 기존 시험 단언 삭제·완화 금지.

## 할 일 1번 — 실패하는 시험 먼저 (`src/server/outbound/*.test.ts`)
- 허용 목록 밖 호스트로 보내면 예외(보내지 않음, 네트워크 호출 0회).
- JSON 본문에 주민번호 형식(######-#######), 카드번호(13~19자리), 계좌·전화·이메일이 있으면 기본 정책에서 송신 전에 가려진다(정책은 호출부가 "이 항목은 꼭 보내야 함"을 키 단위로 명시할 때만 통과 — 허용 목록 방식, 블랙리스트 방식 금지).
- 바이너리 본문(R2 파일 업로드)은 본문을 건드리지 않되 호스트 검사·송신 기록은 한다.
- 송신 기록에는 호스트·경로·메서드·바이트 수·가린 항목 수만 남고 본문·헤더 값(Authorization 등)은 남지 않는다.
- `src/server` 안에서 `fetch(` 를 outbound 모듈 밖에서 직접 쓰면 실패하는 정적 시험(파일 읽어 검사, 시험 파일 제외).
- Sentry beforeSend: 요청 본문·쿠키·Authorization·이메일·IP·주민번호 형식이 든 이벤트를 넣으면 나가는 이벤트에서 모두 빠짐. sendDefaultPii 가 false.

## 할 일
2. `src/server/outbound/send.ts`(이름은 판단): 허용 호스트 목록(환경변수 이름 목록 + 코드 상수, R2 계정 호스트·Supabase 프로젝트 호스트·한국수출입은행 API 호스트), 개인정보 마스킹(허용 목록 키만 원문 통과), 송신 기록(서버 로그, 값 없음), 시간 제한.
3. 세 호출부(koreaExim·broadcast·r2)를 공용 함수로 교체. 동작(요청·응답 형태)은 그대로 — 기존 시험이 그대로 통과해야 한다.
4. Sentry 세 설정 + instrumentation: `sendDefaultPii: false`, `beforeSend`·`beforeSendTransaction`·`beforeBreadcrumb` 에서 2번과 같은 마스킹 규칙 적용(공용 정화 함수를 outbound 모듈에서 가져다 쓴다 — 중복 구현 금지). 화면용 설정은 서버 비밀값을 import 하지 않는다.
5. verify 포그라운드. REPORT_PGR12-EGRESS.md: 실패 먼저 기록, 허용 호스트 목록, 마스킹 규칙과 허용 키 목록, 교체한 호출부 3곳 전후, 시험 결과 숫자, "옛 src/lib 송신 지점 목록(이번 범위 밖, 이전 때 공용 함수로)"을 git grep 으로 뽑아 첨부.
