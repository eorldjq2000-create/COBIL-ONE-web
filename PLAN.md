---
intent: PGR12-PERF1 — 데이터가 쌓여도 느려지지 않게 인덱스를 채운다. 외래키 인덱스 누락 32개 + v2 목록 조회의 실제 정렬·필터 키 인덱스. 채점에서 성능 최저 4점의 근거를 닫는다.
risk: medium
bundle: 인덱스 마이그레이션 1개와 그 시험을 한 계약으로 묶음
owns:
  - db/migrations/0032_perf_indexes.sql
  - tests/pg/fk_index.test.ts
  - tests/pg/list_query_plan.test.ts
  - REPORT_PGR12-PERF1.md
owns_source: 클로드 확인(11-08 16:20) — 마이그레이션 30개 적용 DB(cobil_rlsaudit)에서 pg_constraint 외래키 중 선두 열이 인덱스로 덮이지 않은 것 32개(조회문은 REPORT 에 재현). 목록 조회 정렬·필터는 src/server/resources/sql.ts 와 registry.ts 의 list 정의, src/server/engines/*/schema.ts 의 limit·정렬 키에서 읽는다.
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts && git diff --quiet HEAD -- src scripts db/migrations/0001_init.sql db/migrations/0030_sec_hardening.sql
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이.
**기존 마이그레이션 수정 금지**, 새 파일 0032 하나만. src 수정 금지. 다른 레인이 0031 을 쓰고 있으니 번호는 반드시 0032.
먼저 읽을 것: C:/Users/cs376/.agents/skills/supabase-postgres-best-practices/SKILL.md 와 references 의 index·query 관련 파일.
"모든 테이블에 일괄 인덱스"는 금지 — 쓰기 비용이 든다. 외래키와 실제 조회 패턴에서 나온 것만.

## 할 일 1번 — 실패하는 시험 먼저
- `tests/pg/fk_index.test.ts`: 전체 마이그레이션 적용 새 DB 에서 app 스키마 외래키 중 선두 열이 인덱스로 덮이지 않은 것이 0개. 0032 없이 실패(32개)를 REPORT 에 기록.
- `tests/pg/list_query_plan.test.ts`: 대표 목록 조회 5개(전표 목록·재고 수불·판매주문·구매주문·근태 — registry 의 실제 list SQL 생성기를 써서)를 회사 1개 × 각 2만 행 시드 후 `EXPLAIN (FORMAT JSON)` 해 Seq Scan 이 큰 테이블에 없음(또는 비용 상한)을 단언.

## 할 일
2. `0032_perf_indexes.sql`: 외래키 인덱스(필요하면 (company_id, fk) 복합), 위 5개 조회의 (company_id, 정렬 키) 인덱스. `create index if not exists`. 운영 적용 시 잠금을 줄이려면 concurrently 가 필요하지만 마이그레이션 트랜잭션 안에서는 못 쓰므로 REPORT 에 "운영 적용 시 주의" 한 줄.
3. PG 시험 전체 포그라운드. REPORT_PGR12-PERF1.md: 실패 먼저, 추가 인덱스 목록과 근거(어느 조회·외래키), EXPLAIN 전후 요지, 시험 숫자.
