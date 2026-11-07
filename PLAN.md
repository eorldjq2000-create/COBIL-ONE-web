---
intent: PGR3-Z3 — PGR3-Z2 마무리. Z2 계약이 "같은 객체 재등록 허용"과 "meetings readOnly"를 요구하면서 기존 시험 수정을 금지해, 옛 동작을 단언하던 기존 시험 4건과 충돌했다(계약 결함 — 클로드). 이 4건을 새 정책에 맞게 고치고, 기준선(int 53a85852)부터 있던 ESLint 경고 3건을 없앤다. 운영 코드(src/**)는 바꾸지 않는다.
risk: low
owns:
  - tests/pg/pgr3_0_registry.test.ts
  - tests/pg/pgr3_6_registry.test.ts
  - tests/pg/pgr3_9_registry.test.ts
  - tests/pg/pgr3_8_registry.test.ts
  - tests/pg/pgr2c_auth_expired.test.ts
  - REPORT_PGR3-Z3.md
owns_source: 클로드 확인(11-07 12:20, rebuild/pgr3-zb 1b127a1e 를 int 53a85852 위에 병합한 레인) — Z2 보고서 기준 실패 단언 pgr3_0_registry.test.ts:39, pgr3_6_registry.test.ts:40, pgr3_9_registry.test.ts:64(같은 객체 재등록 toThrow), pgr3_8_registry.test.ts:160 부근(readOnly 9개 목록, meeting 빠짐). ESLint no-restricted-syntax 경고는 pgr2c_auth_expired.test.ts:38·41·49 의 지역 변수 userId(int 에서도 동일 3건). 새 정책 시험은 tests/pg/pgr3_z_registry.test.ts(이미 있음, 수정 금지).
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts && npx eslint src/server src/app/api/v2 tests/pg --max-warnings=0 && node scripts/harness/line-guard.mjs && git diff --quiet HEAD -- src db
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. BOM 금지. push 금지. **커밋하지 마라.** owns 밖 수정 금지(특히 src/**, db/**, pgr3_z_*.test.ts). 단언을 지우거나 약하게 하지 마라 — 옛 단언은 **새 정책을 확인하는 단언으로 바꾼다**.

## 할 일
1. pgr3_0·6·9 의 "중복 이름 등록 시 에러" 시험: 같은 객체 재등록은 오류 없이 넘어가고(`not.toThrow()`, 등록된 객체가 그대로 `getResource` 로 나옴), **같은 이름의 다른 객체**(`{ ...dummyDef }` 처럼 복사본) 등록은 기존 메시지(`/이미 등록된 자원 이름/`)로 throw 하는지 두 단언으로 바꾼다.
2. pgr3_8 의 readOnly 목록: 실제 정의(src/server/resources/domains/groupware_service_board.ts)를 읽고, meeting 이 들어간 10개 목록으로 바꾼다. 시험 이름의 "9개"도 "10개"로.
3. pgr2c_auth_expired 의 지역 변수 `userId` → `user_id`(그 시험 안의 사용처 전부). 동작 변화 없음.
4. 전체 PG 시험 끝 15줄과 ESLint 출력, 바꾼 줄 목록을 REPORT_PGR3-Z3.md 에. 커밋 제안 메시지 1줄. `tuple concurrently updated` 실패는 그 파일만 한 번 재실행.
