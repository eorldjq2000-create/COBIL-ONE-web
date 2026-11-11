---
intent: "PGR50-BNDL — 소형 3건 묶음(bundle: 포털 미수 잔액 AR 한정 1줄, 포털 원장 500건 잘림 표시, 중복 import 1줄 삭제). §1 포털 요약 receivable_balance 가 ledger_side 를 안 걸러 AP(매입) 미결이 섞이면 거래처 미수 잔액이 틀린다. §2 포털 원장 명세가 500건에서 조용히 잘린다 — 잘렸다는 표시가 응답·화면 어디에도 없다. §3 qms 화면 시험이 idem_b6 시험 파일을 import 해 같은 시험이 두 번 돈다."
risk: low
owns:
  - src/server/portal/w4/summary.ts
  - src/server/portal/w4/ledger.ts
  - src/server/portal/w4/types.ts
  - src/lib/portal/client/types.ts
  - src/app/[lang]/portal/ledger/page.tsx
  - src/locales/ko.json
  - src/locales/en.json
  - src/locales/ja.json
  - src/locales/zh.json
  - src/components/qms/__tests__/qms_spec_ncr_capa.ui.test.tsx
  - tests/pg/pgr50_portal_bundle.test.ts
  - REPORT_PGR50_BNDL.md
owns_source: "summary.ts 조건 1줄, ledger.ts 반환 필드 1개, 타입 2곳 필드 1개씩, page.tsx 안내 1줄, 로캘 4개 키 1개씩, qms 시험 import 1줄 삭제. 새 파일은 시험 1개와 보고서."
tests_checked: "summary.ts 를 쓰는 시험: tests/pg/w4_u_summary_delivery.test.ts(114-120 기대 130000, 시드 76-80 전부 AR 이라 값 그대로), src/app/[lang]/portal/__tests__ 의 portal_summary 화면 시험들, src/app/api/portal/isolation.test.ts. ledger.ts 를 쓰는 시험: tests/pg/pgr47_portal_ledger_statement.test.ts·tests/pg/pgr48_portal_ledger_boundary.test.ts(entries 배열만 toEqual, 전체 객체 비교 없음), portal_account_ledger.ui.test.tsx(목 응답에 truncated 없음 → 선택 필드라 무관). 전부 verify 에 있다."
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/pgr50_portal_bundle.test.ts tests/pg/w4_u_summary_delivery.test.ts tests/pg/pgr47_portal_ledger_statement.test.ts tests/pg/pgr48_portal_ledger_boundary.test.ts && npx vitest run -c vitest.ui.config.mts "src/app/[lang]/portal/__tests__" src/components/qms/__tests__/qms_spec_ncr_capa.ui.test.tsx src/lib/v2/__tests__/idem_b6.ui.test.tsx && npx vitest run src/app/api/portal/isolation.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && npm run check-i18n && npm run lint
attempt: 1
open:
  - none
---

# PGR50-BNDL 포털 잔액·원장 잘림 표시·중복 import

## 확정 사실 (조사 끝 — 다시 조사하지 말 것)
- `src/server/portal/w4/summary.ts:33-46` receivable_balance 하위 질의: `WHERE oi.company_id = $1 AND oi.party_id = $2 AND oi.status IN ('OPEN','PARTIALLY_SETTLED') AND oi.original_amount_krw > 0`. `oi.ledger_side` 조건이 없다. 원장(ledger.ts:68)은 `oi.ledger_side = 'AR'` 를 건다.
- `src/server/portal/w4/ledger.ts:60-103` getPortalLedgerStatement: 기간 안 행을 `if (entries.length < 500)` 로만 넣고 넘치는 행은 버린다. 반환 `{ balance, as_of, opening_balance, entries }`.
- `src/server/portal/w4/types.ts:133-138` `PortalLedgerStatementDto`, `src/lib/portal/client/types.ts:173-178` `PortalLedgerResponse`(화면용, 선택 필드 `?`).
- `src/app/[lang]/portal/ledger/page.tsx`: 128줄 `<div className="overflow-x-auto"><table ...>` 로 표를 그린다. `t()` 는 `useLanguage()` 에서 온다. 번역 키는 `src/locales/{ko,en,ja,zh}.json` 에 한글 원문을 키로 둔다(예: `"전기이월"`).
- `src/components/qms/__tests__/qms_spec_ncr_capa.ui.test.tsx:12` `import '@/lib/v2/__tests__/idem_b6.ui.test';` — idem_b6 는 vitest.ui.config.mts 포함 패턴으로 이미 따로 돈다.

## §0 실패하는 시험 먼저 (할 일 1번) — `tests/pg/pgr50_portal_bundle.test.ts` (새 파일, 200줄 이하)
- 요약 준비는 `tests/pg/w4_u_summary_delivery.test.ts` 의 beforeAll·시드(69-87)·요청 함수를 복사한다. 원장 준비는 `tests/pg/pgr47_portal_ledger_statement.test.ts` 의 준비와 `insertLedgerItem`(41-114)을 복사한다.
- 시험 이름과 단언:
  1. `포털 미수 잔액은 AP 미결을 더하지 않는다`: w4_u 시드에 같은 거래처 `ledger_side 'AP'`, `original_amount_krw 40000`, status 'OPEN' 행 1개를 더 넣고 요약 GET → `receivable_balance === 130000`(AP 를 더하면 170000 이 된다).
  2. `원장 명세는 500건까지만 주고 truncated true 를 준다`: 기간 안 POSTED AR 행 501개(insertLedgerItem 반복, 금액 1000) → GET → `entries.length === 500`, `truncated === true`, `balance === 501000`.
  3. `500건 이하면 truncated false`: 행 3개 → `truncated === false`.
- 1·2·3 이 실패하는 것을 먼저 확인한 뒤 §1~§3 을 한다.

## §1 `src/server/portal/w4/summary.ts` — 조건 1줄
- receivable_balance 하위 질의 WHERE 에 `AND oi.ledger_side = 'AR'` 를 추가한다. 다른 열·질의는 건드리지 않는다.

## §2 원장 잘림 표시
- `ledger.ts`: 함수 안에 `let truncated = false;` 를 두고, 기간 안 행인데 `entries.length >= 500` 이라 못 넣을 때 `truncated = true`. 반환 객체에 `truncated` 추가. 500 숫자와 잔액 계산은 바꾸지 않는다.
- `src/server/portal/w4/types.ts` PortalLedgerStatementDto 에 `truncated: boolean;`.
- `src/lib/portal/client/types.ts` PortalLedgerResponse 에 `truncated?: boolean;`.
- `page.tsx`: 128줄 `<div className="overflow-x-auto">` 바로 앞(같은 분기 안)에 `{data.truncated && (<p role="status" className="px-4 py-2 text-xs text-amber-700 dark:text-amber-400">{t('최근 500건까지만 표시됩니다. 기간을 좁혀 조회하세요.')}</p>)}` — 분기가 하나의 요소만 받으면 `<>...</>` 로 감싼다.
- 로캘 4개에 키 `"최근 500건까지만 표시됩니다. 기간을 좁혀 조회하세요."` 추가: ko 는 같은 문장, en `"Only the latest 500 entries are shown. Narrow the date range."`, ja `"最新500件のみ表示されます。期間を絞って照会してください。"`, zh `"仅显示最近500条记录。请缩小查询期间。"`. 각 파일에서 `"전기이월"` 줄 바로 다음 줄에 넣고 JSON 문법(쉼표)을 지킨다. 편집 도구로 넣고 셸 리다이렉트로 쓰지 마라(한글이 ??로 깨진다).

## §3 중복 import
- `qms_spec_ncr_capa.ui.test.tsx:12` 줄 하나만 지운다. 다른 줄·단언은 건드리지 않는다.

## §4 완료 보고 — `REPORT_PGR50_BNDL.md`
- 바꾼 파일:줄, 시험 3개의 처음 실패 → 통과 기록, verify 출력 마지막 20줄, 로캘 4개 파일이 `node -e "JSON.parse(require('fs').readFileSync(f))"` 로 파싱되는지 결과.

## §5 금지 (이름으로)
- w4_u_summary_delivery·pgr47·pgr48·portal_account_ledger·idem_b6 시험 파일 수정 금지. 기대값 130000 변경 금지.
- 500 상한 제거·변경 금지, 잔액 계산 변경 금지.
- 로캘 파일 정렬·재포맷 금지(키 1개 추가 외 diff 0줄).
- 단언 완화·skip·only 금지. 새 eslint 경고 추가 금지(경고 래칫 220). 커밋·push 금지.
