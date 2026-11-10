---
intent: "PGR34-TCG — 어느 시험 설정에도 수집되지 않는 시험 파일을 잡는 하네스 게이트(test-collection-guard). 11-10 에 새 시험 12개가 tests/ui·tests/finance 에 있어 한 번도 안 돌았는데 레인 보고는 모두 PASS 였다."
risk: medium
owns:
  - "scripts/harness/test-collection-guard.mjs"
  - "scripts/harness/test-collection-guard.test.mjs"
  - "scripts/harness/test-collection-baseline.json"
  - "scripts/harness.mjs"
  - "REPORT_PGR34-TCG.md"
owns_source: "클로드 확인(11-10 13:30) — 통합 1223566d. 게이트 등록부 scripts/harness.mjs:21-40(name/cmd 배열), 래칫 선례 scripts/harness/firebase-ratchet.mjs + firebase-baseline.json. 시험 설정 11개: vitest.config.mts, vitest.ui.config.mts, vitest.pg.config.mts, vitest.rules.config.mts, vitest.storage-rules.config.mts, vitest.lot-emu.config.mts, vitest.ratelimit-emu.config.mts, apps/admin/vitest.config.mts, apps/admin/vitest.auth-ui.config.mts, tests/shell/vitest.config.mts, playwright.config.ts. 클로드 실측: `npx vitest list --filesOnly --json -c <설정>` 가 [{file: 절대경로}] 를 준다. git ls-files 시험 파일 3108개."
verify: "node scripts/harness/test-collection-guard.test.mjs && node scripts/harness/test-collection-guard.mjs"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이.
**검사를 끄거나 기준선을 부풀려 통과시키는 것 금지. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 할 일
1. **실패하는 시험 먼저** scripts/harness/test-collection-guard.test.mjs(node 로 바로 실행, assert 사용, 외부 프로세스 없음): 순수 함수 `findUncollected(allTestFiles, collectedFiles)` 와 `judge(uncollected, baseline)` 를 import 해서
   - (a) 수집 목록에 없는 파일만 돌려준다(경로 구분자 \ 와 /, 대소문자 드라이브 문자 A: 와 a: 를 같게 본다).
   - (b) 기준선에 있는 파일은 통과, 기준선에 없는 새 미수집 파일이 1개라도 있으면 실패하고 그 경로를 메시지에 넣는다.
   - (c) 기준선에 있던 파일이 이제 수집되면(또는 지워지면) 통과하고 "기준선에서 빼라" 안내를 낸다(래칫 — 늘지만 않게).
   - (d) .test.mjs·.test.js 처럼 node 로 직접 돌리는 스크립트 시험(scripts/harness/*.test.mjs 등)은 대상에서 뺀다 — 대상은 `.test.ts`·`.test.tsx`·`.spec.ts`·`.spec.tsx` 만.
2. scripts/harness/test-collection-guard.mjs:
   - 대상 파일 = `git ls-files` 중 1-(d) 확장자.
   - 수집 파일 = 위 owns_source 의 vitest 설정 10개 각각 `npx vitest list --filesOnly --json -c <설정>` 결과의 file 합집합 + `npx playwright test --list --reporter=json -c playwright.config.ts` 의 파일 목록(이 명령이 실패하면 tests/e2e 아래 *.spec.ts 를 수집된 것으로 보고 REPORT 에 그 사실을 적는다). 설정 하나가 실패하면 게이트 실패(조용히 건너뛰기 금지).
   - 기준선 scripts/harness/test-collection-baseline.json = 지금 통합 브랜치에서 실제로 미수집인 파일 목록 그대로(첫 실행 결과). 파일 수와 목록 원문을 REPORT 에. 이 목록을 줄이는 일은 이번 범위가 아니다.
   - 출력: `[Test Collection] PASS: 미수집 N개(기준선 N개)` 또는 `FAIL: 새 미수집 파일 …`. 실패 시 종료 코드 1.
3. scripts/harness.mjs:21-40 게이트 배열에 `{ name: 'test-collection', cmd: 'node scripts/harness/test-collection-guard.mjs' }` 를 line-guard 바로 뒤에 추가.
4. 깨뜨려서 검증: 임시로 tests/ui/__tcg_probe.test.tsx(내용 `import { it } from 'vitest'; it('x', () => {});`)를 만들고 `git add -N` 한 뒤 게이트 → FAIL 원문을 REPORT 에, 그 파일을 지우고 `git reset -q -- tests/ui/__tcg_probe.test.tsx` 한 뒤 다시 → PASS 원문.
5. 검증: `node scripts/harness/test-collection-guard.test.mjs`, `node scripts/harness/test-collection-guard.mjs`. 소요 시간도 REPORT 에.

## 금지
- 기존 시험 파일 이동·삭제, vitest·playwright 설정 파일 수정.
- 기준선에 4번 시험용 파일을 넣는 것, 기준선 손으로 지어내기(첫 실행 원문 그대로).
- scripts/harness.mjs:21-40 의 다른 게이트 순서·명령 변경.
