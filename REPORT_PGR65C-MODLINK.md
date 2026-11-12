# PGR65C-MODLINK 구현 보고서

## 1. §0 전제 확인 결과
- `access_mode` grep 결과:
  ```
  db/migrations/0060_module_purchase.sql:5:  add column if not exists access_mode text not null default 'ON' check (access_mode in ('ON', 'READ_ONLY'));
  db/migrations/0060_module_purchase.sql:56:  insert into app.company_feature_module (company_id, module_id, enabled, access_mode, updated_at)
  db/migrations/0060_module_purchase.sql:61:  set enabled = excluded.enabled, access_mode = 'ON', updated_at = clock_timestamp();
  db/migrations/0060_module_purchase.sql:127:    raise exception using errcode = '22023', message = 'INVALID_ACCESS_MODE';
  db/migrations/0060_module_purchase.sql:135:  set access_mode = p_mode,
  db/migrations/0060_module_purchase.sql:139:    and access_mode <> p_mode;
  ```
- `claim_module_activation_events` grep 결과: 0건 (0061 이전 생성 없음 확인).
- `COBIL_TEST_GRANT_ALL_MODULES` grep 결과:
  ```
  scripts/db/migrate.mjs:114:    if (process.env.COBIL_TEST_GRANT_ALL_MODULES === '1') {
  vitest.pg.config.mts:17:      COBIL_TEST_GRANT_ALL_MODULES: '1',
  ```
- `ls db/migrations` 최신 번호: `0060_module_purchase.sql` -> 신규 마이그레이션 `0061_shipment_direct.sql` 생성.

## 2. 실제 마이그레이션 파일 이름
- `db/migrations/0061_shipment_direct.sql`

## 3. 바뀐 파일과 줄 수
| 파일 경로 | 최종 줄 수 | 비고 |
|---|---|---|
| `db/migrations/0061_shipment_direct.sql` | 25 | 신규 |
| `src/lib/subscription/moduleLinks.ts` | 40 | 신규 |
| `src/lib/subscription/moduleLinks.test.ts` | 51 | 신규 |
| `src/server/modules/hasModules.ts` | 33 | 신규 |
| `src/server/modules/moduleBackfill.ts` | 163 | 신규 (200줄 이하) |
| `src/app/api/v2/cron/module-backfill/route.ts` | 24 | 신규 |
| `src/server/logistics/w4/directShipment.ts` | 129 | 신규 (200줄 이하) |
| `src/app/api/v2/shipments/direct/route.ts` | 11 | 신규 |
| `src/server/logistics/w4/shipment.ts` | 190 | 수정 (200줄 이하 유지) |
| `src/server/logistics/w4/picking.ts` | 79 | 수정 |
| `src/server/engines/approval/completion.ts` | 71 | 수정 |
| `src/server/purchasing/shortage.ts` | 102 | 수정 |
| `src/server/finance/createSalesJournalEntry.ts` | 56 | 수정 |
| `tests/pg/fixtures/pgr65c_env.ts` | 59 | 신규 (80줄 이하) |
| `tests/pg/pgr65c_links.test.ts` | 164 | 신규 (200줄 이하) |
| `tests/pg/pgr65c_direct_shipment.test.ts` | 186 | 신규 (200줄 이하) |
| `tests/pg/pgr65c_backfill.test.ts` | 176 | 신규 (200줄 이하) |
| `tests/pg/pgr65c_purchasing.test.ts` | 166 | 신규 (200줄 이하) |

모든 신규/수정 파일 200줄 이하 원칙 및 `pgr65c_env.ts` 80줄 이하 원칙 준수 확인.

## 4. §0 구현 전 실패 시험 목록
- `src/lib/subscription/moduleLinks.test.ts`:
  - `M1: linkW4Modules(L1) returns sorted W4 modules`
  - `M2: linkW4Modules(L2) returns sorted W4 modules`
  - `M3: linkW4Modules(L3) returns sorted W4 modules`
  - `M4: linkW4Modules(L4) returns sorted W4 modules`
  - `throws on unknown link id`
  - `M6: all W4 modules match ALL_W4_MODULE_IDS with no duplicates`
  - `M7: MODULE_LINKS structure and requirements match PRD`
- `tests/pg/pgr65c_links.test.ts`:
  - `T3-1: F disabled -> full shipment succeeds, journal entry skipped, skippedLinks [L2]`
  - `T3-1b: F enabled with READ_ONLY -> full shipment behaves like T3-1`
  - `T3-1c: F disabled -> partial shipment confirm skips journal, skippedLinks [L2]`
  - `L1-a: S,P,U disabled -> full shipment returns 409 LINK_DISABLED`
- `tests/pg/pgr65c_direct_shipment.test.ts`:
  - `D1: SCM only -> direct shipment creates SHIPPED shipment without journal, skippedLinks [L2]`
  - `D2: F enabled -> direct shipment posts journal entry`
  - `D3: insufficient stock returns 409 INSUFFICIENT_STOCK`
  - `D4: invalid schemas return 400`
  - `D5: invalid party_id returns 409 INVALID_REFERENCE`
  - `D6: backfill creates retroactive journal for D1 shipment`
- `tests/pg/pgr65c_backfill.test.ts`:
  - `T4-1: L2 backfill creates retro journals; closed period uses todayKst with prefix`
  - `T4-2: re-running L2 backfill is idempotent`
  - `T4-3: L1, L4 events are no-ops in backfill`
  - `T4-6: missing or wrong cron secret returns 401 UNAUTHORIZED`
  - `T4-7: F disabled -> backfill skips retroactive journal creation`
  - `claim_module_activation_events claims batches and ignores other topics`
- `tests/pg/pgr65c_purchasing.test.ts`:
  - `T3-3a & T3-3b: A disabled skips L3; A enabled issues PO`
  - `T3-4a & T3-4b: N disabled blocks from-shortage with 409 LINK_DISABLED; N enabled succeeds`
  - `T4-4: L3 backfill issues DRAFT POs and is idempotent`
  - `T4-5 & T4-5b: L3 backfill retries on inactive supplier up to 3 times then marks DEAD`

## 5. verify 단계별 결과 (파일별 통과 수)
- `npx tsc --noEmit -p .`: exit 0 (0 errors)
- `npm run typecheck:strict`: exit 0 (0 errors)
- 단위 테스트 (Node):
  - `src/lib/subscription/moduleLinks.test.ts`: 8 passed
  - `src/lib/subscription/apiModuleGate.coverage.test.ts`: 4 passed
  - `src/server/logistics/w4/logistics.test.ts`: 44 passed
- PG 통합 테스트:
  - `tests/pg/pgr65c_links.test.ts`: 6 passed
  - `tests/pg/pgr65c_direct_shipment.test.ts`: 6 passed
  - `tests/pg/pgr65c_backfill.test.ts`: 6 passed
  - `tests/pg/pgr65c_purchasing.test.ts`: 4 passed
  - `tests/pg/w4_l_shipment.test.ts`: 10 passed
  - `tests/pg/w4_l_atomicity.test.ts`: 5 passed
  - `tests/pg/pgr3_3_flow_logistics.test.ts`: 4 passed
  - `tests/pg/e2e.test.ts`: 3 passed
  - `tests/pg/concurrency.test.ts`: 5 passed
  - `tests/pg/pgr2c_sales_order_limit.test.ts`: 2 passed
  - `tests/pg/w4_p_http.test.ts`: 12 passed
  - `tests/pg/w4_p_approval.test.ts`: 4 passed
  - `tests/pg/w4_a_atomicity.test.ts`: 3 passed
  - `tests/pg/w4_purchase_order_lifecycle.test.ts`: 7 passed
  - `tests/pg/pgr3_2_registry.test.ts`: 4 passed
  - `tests/pg/w4_bs2_autopay_renewal.test.ts`: 6 passed
  - `tests/pg/sec_hardening.test.ts`: 15 passed
- 하네스 게이트:
  - `node scripts/harness/line-guard.mjs`: PASS (200줄 초과 파일 개수: 0)
  - `node scripts/harness/kst-guard.mjs`: PASS
  - `node scripts/harness/error-leak-guard.mjs`: PASS
  - `node scripts/harness/route-params-guard.mjs`: PASS
  - `node scripts/harness/test-collection-guard.mjs`: PASS
  - `npm run lint`: PASS (errors=0, warnings=206 <= 220)

## 6. 남은 막음 표
- 없음
