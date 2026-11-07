---
intent: PGR3-Z2 — (1차 시도 PGR3-Z 는 레인 시험이 같은 자원을 다시 등록해 중복 오류로 멈춤 — 등록부를 같은 객체 재등록 허용으로 고쳐 다시 한다. CX5 검수 지적 6건(PGR3-Y)도 같은 파일들이라 묶는다.) 도메인 등록 레인 PGR3-1~9 를 통합 브랜치에 합친 뒤 마무리. 레인들은 충돌을 피하려고 src/server/resources/index.ts 를 건드리지 않았으므로 운영 라우트에서는 아직 도메인 자원이 안 보인다(시험만 직접 등록). 이 계약이 ① index.ts 에 모든 도메인 등록을 모으고, ② 전체 합본 등록 시험(이름·테이블 중복 0, 도메인 지도 2~31절 테이블 전수 대비 누락 목록 고정)을 넣고, ③ PGR3-3 이 남긴 깨진 한글 주석(src/server/resources/domains/inventory_logistics_parcel.ts, 셸이 한글을 ? 로 씀)을 고친다. 새 기능은 넣지 않는다.
bundle: 레인 통합 마무리 + CX5 검수 보정 6건을 한 계약으로 묶음
risk: medium
owns:
  - src/server/resources/index.ts
  - src/server/resources/registry.ts
  - src/server/resources/domains/groupware_service_board.ts
  - src/server/resources/domains/sales_purchase_trade.ts
  - src/server/resources/domains/hr_approval_hr3.ts
  - src/server/resources/domains/master2_crm.ts
  - _prod_batches/PGR3-Z2/COMMIT_MSG.txt
  - src/server/resources/domains/inventory_logistics_parcel.ts
  - tests/pg/pgr3_z_*.test.ts
  - REPORT_PGR3-Z2.md
owns_source: 클로드 확인(11-07, rebuild/pgr2-int 9ce1422c) — src/server/resources/index.ts 의 initDefaultResources() 는 domains/master.ts 의 masterResources 만 등록한다. 각 레인은 src/server/resources/domains/ 아래 자기 파일에서 ResourceDef 배열을 export 한다(파일·배열 이름은 ls 와 grep 'export const .*Resources' 로 확인). 레인 시험은 beforeAll 에서 registerResources 로 직접 등록하며 이름 중복이면 실패한다 — index.ts 가 같은 모듈을 먼저 등록하면 레인 시험의 registerResources 가 중복으로 실패할 수 있다(먼저 확인하고 다르면 멈추고 REPORT).
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts && node scripts/harness/line-guard.mjs && npx eslint src/server tests/pg --max-warnings=0 && node scripts/harness/error-leak-guard.mjs && node scripts/harness/route-params-guard.mjs && test "$(git diff 9ce1422c -- src | grep -c '???')" = 0 && test -z "$(git diff --name-only --diff-filter=MD 9ce1422c -- tests/pg)"
attempt: 2
prior_failure:
  - registry.ts 를 금지해 레인 시험의 직접 registerResources 가 index 선등록과 중복 오류를 냄(pgr3_2_seed.ts:31, pgr3_3_seed.ts:25, pgr3_6_registry.test.ts:28)
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. BOM 금지. push·금고 접근 금지. **PLAN.md 를 커밋에 넣지 마라.** 커밋은 맨 끝 한 번: `printf '%s
' "feat(resources): PGR3-Z2 도메인 등록 통합과 검수 보정" > _prod_batches/PGR3-Z2/COMMIT_MSG.txt && git -c core.hooksPath=/dev/null commit -F _prod_batches/PGR3-Z2/COMMIT_MSG.txt -- <바뀐 owns 파일들>`. 기존 시험 수정 금지(새 시험 `tests/pg/pgr3_z_*.test.ts`). `npm install` 금지. 한글은 편집 도구로 써라(셸 echo·printf 로 한글을 파일에 쓰지 마라 — 그래서 ? 로 깨졌다).

**DB:** 로컬 Postgres `127.0.0.1:5432`, postgres trust(WSL). `tuple concurrently updated` 실패는 그 파일만 한 번 재실행.

## 할 일 (실패하는 시험 먼저 → 고침 → 통과)

1. **등록부 재등록 허용:** registry.ts 의 registerResources 에서 이미 같은 이름이 있을 때 **등록된 객체와 `===` 로 같은 객체면 건너뛰고**, 다른 객체면 지금처럼 오류. 시험: 같은 배열 두 번 등록 성공, 같은 이름·다른 객체 오류. 이것으로 레인 시험의 직접 등록과 index 선등록이 함께 동작해야 한다(레인 시험은 고치지 마라).
2. **index.ts 등록 모음:** domains/ 아래 모든 도메인 배열(master 포함)을 import 해 initDefaultResources 에서 등록. 순서는 파일 이름 순.
3. **합본 시험** `tests/pg/pgr3_z_registry.test.ts`: index.ts 를 import 한 상태에서 ① 등록 이름 중복 0, ② 같은 테이블을 두 자원이 쓰는 경우 0(있으면 목록을 시험 상수로 고정하고 이유 주석), ③ 01_domain_map.md 2~31절 "- 테이블:" 에서 파싱한 테이블 집합 대비 등록 안 된 테이블 목록을 시험 상수 `NOT_REGISTERED` 로 고정(각 줄에 어느 레인 REPORT 의 제외 사유인지 주석), ④ 모든 자원 GET 목록 200(빈 회사로), ⑤ 29절 자원은 전부 readOnly.
4. **깨진 주석:** inventory_logistics_parcel.ts 의 `?` 로 깨진 주석 줄을 같은 위치의 코드가 하는 일을 설명하는 한국어 주석으로 다시 쓴다(코드는 바꾸지 마라). `git diff 9ce1422c -- src | grep -c '???'` 가 0.
5. **CX5 검수 보정 6건**(코빌원/_debate_arch/pgr3_registry_codex_review.md, 클로드 판정):
   a. calendar-events: `editableStatuses: ['TENTATIVE']`(그 자원 transitions 의 첫 상태가 다르면 그 첫 상태). freight-costs: 같은 방식으로 첫 상태(ESTIMATED).
   b. meetings: `readOnly: true`, cancellable false.
   c. hiddenColumns 에 추가: trade-documents `extracted_fields`, severance-pays `calculation_base_json`, crm-leads `normalized_email`(기존 hiddenColumns 는 유지).
   d. 시험 `tests/pg/pgr3_z_fixes.test.ts`(beforeAll 에서 해당 도메인 배열을 registerResources — 이미 index 가 등록했으면 getResource 로 같은 객체인지 확인하고 건너뜀): CONFIRMED calendar-event PATCH → 409(쓰기 0), freight-cost CONFIRMED PATCH → 409, meetings POST·PATCH → 405, 세 숨김 열에 값을 넣은 행의 GET 단건·목록 응답에 그 키 없음.
   - 수주 배송지·거래처 주소 열은 숨기지 마라(사장님 결정 대기).
6. **REPORT_PGR3-Z2.md**: 등록 자원 총수, NOT_REGISTERED 목록과 사유 요약, verify 끝 20줄, 커밋 제안 메시지 1줄.

## 금지
owns 밖 수정(types·sql·redact·지정 밖 도메인 파일·레인 시험), 시험 단언 완화, 지정 6건 밖 등록 변경.
