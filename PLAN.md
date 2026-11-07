---
intent: PGR9-INT4 — 검수 합격한 PGR8-R3(그룹웨어 자원, 이 레인 feddd3e6)을 통합 브랜치 최신(35630d0c, R4 포함)과 합친다. 두 레인이 같은 기존 시험의 등록 자원 수를 각자 고쳐 충돌하므로, 둘 다 반영한 값으로 해결하고 전체 pgr3 시험을 통과시킨다.
risk: low
bundle: 병합 충돌 해결 1건(시험 1파일) — 단독이지만 통합 차단 요인이라 즉시 처리
owns:
  - tests/pg/pgr3_z_registry.test.ts (충돌 구간만)
  - PLAN.md (충돌 시 이 계약 쪽을 남긴다)
  - docs/design/pg-rebuild/01_domain_map.md (충돌 시 양쪽 행 모두 남김)
  - REPORT_PGR9-INT4.md
owns_source: 클로드 확인(11-08 06:40) — 이 레인(rebuild/pgr8-r3-g, 2a49bcde)에서 `git merge --no-ff 35630d0c` 를 하면 PLAN.md 와 tests/pg/pgr3_z_registry.test.ts 가 충돌했다. R3 는 등록 자원 수를 233(system_notice 추가)으로, R4 는 234(privacy_request·support_access 추가, 지도에 없는 목록 2개)로 고쳤다. 기준 232 에서 R3 +1, R4 +2.
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/pgr3_ tests/pg/pgr8_r3_ tests/pg/pgr8_r4_ && node scripts/harness/line-guard.mjs && npx eslint tests/pg --ext .ts --max-warnings=0
attempt: 1
open:
  - none
---

포그라운드로만(시험을 백그라운드로 띄우고 기다리지 마라). 하위 에이전트 금지. push 금지. BOM 없이. 한글은 편집 도구로. 운영 코드(src/**)·마이그레이션은 고치지 마라 — 충돌은 시험·문서에만 있다.

## 할 일
1. 이 레인 폴더에서 `git merge --no-ff 35630d0c` 실행.
2. PLAN.md 충돌은 이 계약(HEAD 쪽) 내용을 남긴다.
3. tests/pg/pgr3_z_registry.test.ts 충돌: 양쪽 변경을 모두 반영한다 — 등록 자원 수는 두 레인 추가분을 합친 값(R3 의 system_notice + R4 의 privacy_request·support_access), 지도에 없는 등록 목록은 R4 쪽 목록에 R3 가 지도에 넣은 system_notice 는 빠진 상태 그대로 유지(R3 는 도메인 지도에 행을 넣었다). 숫자는 추측하지 말고 시험을 돌려 실제 등록 수와 맞춘 뒤, 그 수가 기준 232 + 3 = 235 인지 확인하라. 다르면 이유를 REPORT 에.
4. 01_domain_map.md 가 충돌하면 양쪽 행 모두 남긴다.
5. 충돌 해결 후 verify 전체 exit 0 을 확인하고 병합 커밋을 만든다(메시지: "merge: 통합 최신(35630d0c)을 PGR8-R3 레인에 합침 — pgr3_z_registry 자원 수 충돌 해결"). --no-verify 금지.

## REPORT_PGR9-INT4.md
충돌 구간 전/후, 최종 등록 수, verify 각 명령 exit code·통과 수 원문.
