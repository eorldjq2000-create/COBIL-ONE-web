---
intent: PGR8-R1 — 자원 보강(영업·구매·샘플). 화면 연결 1차(PGR6 UI1~6)에서 화면이 쓰는 필드가 v2 범용 자원에 없거나(지어낸 필드로 메운 사고가 있었다) 자원이 readOnly·부재여서 보류된 화면을 풀기 위해, 옛 화면이 실제로 쓰는 필드를 대조해 자원·열을 보강한다.
risk: medium
owns:
  - src/server/resources/domains/sales_purchase_purchase.ts
  - src/server/resources/domains/sales_purchase_sales.ts
  - src/server/resources/domains/master.ts
  - src/server/resources/domains/master2_item.ts
  - src/server/resources/domains/inventory_logistics_ledger.ts
  - db/migrations/0025_res_sales.sql
  - tests/pg/pgr8_r1_*.test.ts
  - tests/pg/fixtures/pgr8_r1_*.ts
  - REPORT_PGR8-R1.md
owns_source: 클로드 확인(11-08 01:35, rebuild/pgr2-int 7b17d13c) — 보류 사유 분류는 서브에이전트 검수(A:/lanes/_review_ui/ 로그, 각 레인 A:/lanes/pgr6-ui1~6/REPORT_PGR6-UI*.md 의 보류 표). 자원 정의 파일은 src/server/resources/domains/ 아래 — 위 owns 파일 이름이 실제와 다르면 같은 자원이 정의된 실제 파일로 바꿔 쓰고 REPORT 에 적어라(다른 R 계약과 겹치는 파일이면 고치지 말고 REPORT 에 남긴다). 마이그레이션 번호는 0025 고정(다른 계약이 0021~0029 를 나눠 쓴다). 마지막 기존 마이그레이션은 0020.
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/pgr8_r1_ tests/pg/pgr3_ && node scripts/harness/line-guard.mjs && npx eslint src/server/resources tests/pg --ext .ts --max-warnings=0 && test -z "$(git diff --name-only --diff-filter=MD 7b17d13c -- tests/pg)"
attempt: 1
open:
  - none
---

포그라운드로만(시험을 백그라운드로 띄우고 기다리지 마라). 하위 에이전트 금지. 커밋·push 금지(클로드가 검수 후 커밋). BOM 없이. 한글은 편집 도구로. 파일당 200줄 이하. 기존 시험 수정 금지. 0001~0020 마이그레이션 수정 금지(새 열은 0025_res_sales.sql 에서 alter). **여러 레인이 같이 쓰는 check 제약·enum 을 다시 정의하지 마라. 화면 코드(src/app/**, src/components/**)는 고치지 마라.**

## 원칙 (클로드 확정)
- **필드를 지어내지 마라.** 추가하는 열마다 옛 화면·훅·옛 API 의 실제 사용처(파일:줄)를 REPORT 에 근거로 적는다. 근거 없는 열은 추가하지 않는다.
- 거래처명·품목명 같은 **표시용 이름은 자원에 넣지 마라** — 화면이 parties·items 목록을 따로 읽어 맞춘다.
- 금액은 bigint 원(_krw), 비율·점수는 numeric. 개인정보·비밀 값은 원문 저장 금지(해시·secret_ref).
- 새 자원은 기존 자원 정의 형식(createSchema·updateSchema·listColumns·filters·transitions·readOnly·hiddenColumns)을 그대로 따르고, pgr3_* 레지스트리 전수 시험이 계속 통과해야 한다.

## 할 일 1 (먼저): 새 열·자원마다 실패하는 시험을 먼저 쓴다(tests/pg/pgr8_r1_*.test.ts): 생성→목록 응답에 새 열이 나옴 / 다른 회사 데이터 안 보임 / 금지 전이·readOnly 위반 거부 / 비밀·개인정보 원문 미저장.

## 할 일 2
1. purchase-requisitions: 옛 구매요청 화면(src/app/[lang]/orders/request/**)이 쓰는 title, reason, department_id, 견적 단가(est_price → est_unit_price_krw bigint), 결재선(→ approval_instance 연결은 PGR7-APR 몫이니 approval_instance_id uuid null 열만) 을 실제 열로 추가하고 createSchema·listColumns 에 넣는다.
2. sales-quotations: total_supply_krw·total_tax_krw·total_amount_krw(bigint) 열을 추가하고, sales_quotation_line 이 바뀔 때 합계를 다시 계산하는 트리거(같은 트랜잭션). valid_until(date) 이 없으면 추가. listColumns 에 합계·valid_until.
3. items 목록에서 재고를 보여 달라는 요구는 자원에 열을 넣지 말고 stock-balances 자원(item_id 필터)으로 화면이 따로 읽게 한다 — stock-balances 의 listColumns·filters 에 item_id·warehouse_id·on_hand·reserved 가 있는지 확인하고 없으면 추가. items 에 safety_stock_qty(numeric) 열이 없으면 추가.
4. sample-requests 자원 신설: 옛 src/app/[lang]/sales/samples 와 src/components/samples/** 가 쓰는 필드를 그대로 열로(party_id, item_id, quantity, requested_on, status DRAFT/REQUESTED/SHIPPED/CLOSED, memo). 테이블이 0001 에 있으면 자원만 등록.

## REPORT_PGR8-R1.md
추가한 열·자원 표(근거 파일:줄), 못 한 것과 이유, 시험 이름·통과 수(원문), verify 각 명령 exit code.
