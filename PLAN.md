---
intent: "PGR168-DBFIX 보정: 0075 에 남은 (3) Realtime 래퍼 블록 삭제(2차 계약 1번 누락분). 0041 정책은 app USAGE 없이 동작하므로 래퍼가 필요 없다"
risk: high
base: "134dd3c1"
owns:
  - db/migrations/0075_realtime_policy_compat.sql
  - scripts/db/migrate.mjs
  - scripts/db/compat-prep.mjs
  - src/server/realtime/broadcast.ts
  - tests/pg/w4_realtime_channel_policy.test.ts
  - tests/pg/pgr2d_signal.test.ts
  - tests/pg/pgr168_migrate_compat.test.ts
  - REPORT_PGR168-DBFIX.md
owns_source: "클로드 확인(lane/pgr168-dbfix 52080858): 0075_realtime_policy_compat.sql:33-70 이 지울 블록. 이 파일을 읽는 시험은 pgr168_migrate_compat.test.ts(전체 마이그레이션 적용·uuidv7·pgcrypto 만 단언)뿐이고 cobil_realtime 을 단언하는 시험은 없다."
verify: npx vitest run -c vitest.pg.config.mts tests/pg/pgr168_migrate_compat.test.ts tests/pg/w4_realtime_channel_policy.test.ts
attempt: 3
prior_failure:
  - "2차: 0075 맨 위 주석은 고쳤지만 (3) 블록(33~70행)을 지우지 않고 커밋했다"
open:
  - none
---

# PGR168-DBFIX 보정 (attempt 3)

## 할 일
1. `db/migrations/0075_realtime_policy_compat.sql` 의 32행 `end $$;`(pgcrypto 블록의 끝) **다음 줄부터 파일 끝(70행 `end $$;`)까지 전부 삭제**한다. 지우는 범위는 33행 빈 줄, 34행 `-- (3) Realtime(Supabase)이 있을 때만. …` 주석, 35~70행 `do $$ … end $$;` 블록이다.
2. 결과 파일은 32행 `end $$;` 로 끝나고 그 뒤에 줄바꿈 하나만 있다. 1~32행은 한 글자도 바꾸지 않는다.
3. 파일에 `cobil_realtime` 이라는 글자가 한 번도 남지 않아야 한다.

## 허용
- 커밋 메시지:
git commit -m "fix(db): PGR168-DBFIX 0075 에서 Realtime 래퍼 블록 제거(0041 은 USAGE 없이 동작)"

## 금지
- `db/migrations/0075_realtime_policy_compat.sql:1-32` 수정 금지. 다른 파일 수정 금지.
