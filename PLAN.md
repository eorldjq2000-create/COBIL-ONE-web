---
intent: "PGR25-INTFIX — 통합 브랜치에 C-U·F-S·H-S·L-S·G-S 를 합친 뒤 깨진 PG 시험 1건(w4_l_atomicity, 재무 계정 부재 전제)을 합류 상태에 맞게 고친다."
risk: low
bundle: "병합 상호작용 보정 1건."
owns:
  - tests/pg/w4_l_atomicity.test.ts
  - tests/pg/fixtures/**
  - src/server/logistics/w4/**
  - REPORT_PGR25-INTFIX.md
owns_source: "클로드 확인(11-09 20:45) — 통합 b5c67709 에서 PG 277파일 중 1 실패: tests/pg/w4_l_atomicity.test.ts 'F 계정 부재는 이미 시도한 출하·수불까지 같은 트랜잭션으로…'. L-S 단독에서는 통과, F-S 병합 뒤 실패."
verify: "npx tsc --noEmit && npx vitest run -c vitest.pg.config.mts"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. **기능을 지우거나 503 으로 바꾸거나 단언을 지워 통과시키는 것 금지(사장님 지시).**

## 할 일
1. `npx vitest run -c vitest.pg.config.mts tests/pg/w4_l_atomicity.test.ts` 실패 원문을 REPORT 에.
2. 원인 판정: F-S 합류로 재무 계정이 생겨 "계정 부재" 시나리오의 전제가 무너진 것이면, 시험 픽스처에서 그 시험만 계정이 없는 회사를 쓰도록 바꿔 **같은 성질(계정이 없으면 출하·수불까지 함께 롤백)** 을 계속 검사한다. 코드 회귀면 코드를 고친다.
3. 추가로 "계정이 있으면 출하·수불·전표가 함께 확정된다" 성공 시험을 더한다.
4. PG 전체 요약 줄 원문을 REPORT 최종 검증 절에.
