---
intent: PGR12-GATES — 하네스를 새 구조(Postgres)에 맞춘다. PG 실DB·UI 시험을 게이트로 넣고, Firestore 시절 게이트 3개를 은퇴, 건너뜀(skip)을 통과로 세지 않게, Firebase import 래칫, 비밀값·개인정보가 화면 번들로 새지 않게 막는 게이트를 추가. 레인 정션 탓에 안 돌던 build 게이트를 돌릴 빌드 전용 폴더를 만든다.
risk: medium
bundle: 하네스 게이트 정비 6건을 한 계약으로 묶음(같은 파일 scripts/harness.mjs)
owns:
  - scripts/harness.mjs
  - scripts/harness/**
  - package.json
  - REPORT_PGR12-GATES.md
owns_source: 클로드 확인(11-08 16:20) — scripts/harness.mjs:9~28 게이트 19개에 PG(vitest.pg.config.mts)·UI(vitest.ui.config.mts) 없음, rules-parity·indexes-parity·usage-limits-parity 는 Firestore 시절 게이트. build 실패는 레인 node_modules 정션 탓(_int12_harness.log:85, base_harness.log:118 동일). Firebase import 비시험 src 파일 665개(git grep). NEXT_PUBLIC_ 변수 16종(git grep -oh), 서버 비밀 환경변수가 'use client' 파일에서 쓰이는지 검사하는 게이트 없음(scripts/harness 목록).
verify: node scripts/harness/firebase-ratchet.mjs && node scripts/harness/client-secret-guard.mjs && node scripts/harness/api-smoke.mjs; node --test scripts/harness/*.test.mjs && git diff --quiet HEAD -- src db tests
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라(클로드가 검수 후 커밋). BOM 없이.
**기존 게이트의 기준선 파일(baseline*.json)을 완화하지 마라.** src·db·tests 는 수정 금지(읽기만).
새 게이트 스크립트마다 `scripts/harness/<이름>.test.mjs` 로 **일부러 깨뜨린 입력에서 실패하는지** 시험한다(node --test). 게이트가 위반을 못 잡으면 게이트가 아니다.

## 할 일
1. **PG 게이트·UI 게이트 추가** — harness.mjs gates 에 `{ name: 'pg', cmd: 'npx vitest run -c vitest.pg.config.mts' }`, `{ name: 'ui', cmd: 'npx vitest run -c vitest.ui.config.mts' }`. PG 서버(127.0.0.1:5432)가 안 떠 있으면 건너뛰지 말고 FAIL(메시지에 "WSL Postgres 를 켜라").
2. **Firestore 게이트 은퇴** — rules-parity·indexes-parity·usage-limits-parity 를 gates 배열에서 뺀다. 스크립트 파일은 지우지 말고 맨 위에 "은퇴 2026-11-08: Postgres 재구성(ADR D1)으로 대상 없음" 주석.
3. **건너뜀 ≠ 통과** — api-smoke 등 환경 미비로 건너뛰는 게이트는 결과를 PASS 가 아니라 SKIP 으로 표시하고, 하네스 요약에 SKIP 개수를 따로 낸다. SKIP 이 하나라도 있으면 종합 exit 는 0 이 아니다(환경변수 HARNESS_ALLOW_SKIP=1 일 때만 0).
4. **Firebase import 래칫** `scripts/harness/firebase-ratchet.mjs` — 비시험 src 파일 중 `firebase`·`firebase-admin`·`@/lib/firebase` 를 import 하는 파일 수를 세어 기준선(현재 값, 측정해 baseline 파일에 기록)보다 늘면 실패, 줄면 "기준선을 낮출 수 있음" 안내. gates 에 등록.
5. **화면 번들 비밀값·개인정보 게이트** `scripts/harness/client-secret-guard.mjs` — ① 'use client' 파일과 src/components·src/hooks·src/contexts 에서 `process.env.` 로 읽는 이름이 NEXT_PUBLIC_ 이 아니면 실패 ② NEXT_PUBLIC_ 이름이 허용 목록(지금 쓰는 16종을 목록 파일로) 밖이면 실패, 특히 이름에 SECRET·PRIVATE·SERVICE_ROLE·PASSWORD·TOKEN 이 들어가면 무조건 실패 ③ 화면 코드에서 `console.log` 로 주민번호·계좌·토큰 계열 변수(rrn·resident·account·token·password·secret 이름)를 찍으면 실패. gates 에 등록.
6. **빌드 전용 폴더** — `git -C A:/lanes/pgr2int worktree add --detach A:/lanes/pgr-build HEAD` 로 만들고 그 안에서 `npm ci`(정션 아님, 실제 설치) 후 `npm run build` 가 성공하는지 확인해 REPORT 에 결과(성공/실패 원문 꼬리 30줄). 이 폴더는 저장소 파일을 바꾸지 않는다.
7. REPORT_PGR12-GATES.md: 바뀐 게이트 목록, 각 새 게이트의 "깨뜨린 입력에서 실패" 증거, 래칫 기준선 수치, 6번 결과.
