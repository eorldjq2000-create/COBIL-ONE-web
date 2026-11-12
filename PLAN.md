---
intent: "PGR74-I18N: PGR65D·PGR69 가 i18n 게이트(scripts/check_i18n.js)를 깨뜨렸다 — ko.json 에 없는 키 32개(상한 0)와 동적 t(식) 호출 102개(상한 92). 모듈 연결 라벨 4개도 사전에 없다. 키를 사전에 넣고, 모듈·연결 이름 번역을 공용 함수 하나로 모아 동적 호출을 상한 안으로 되돌린다(동작 변화 없음)"
risk: medium
base: "fc78378b"
owns:
  - src/locales/ko.json
  - src/lib/subscription/catalogText.ts
  - src/lib/subscription/catalogText.test.ts
  - src/app/[lang]/settings/billing/components/ModuleLinksBox.tsx
  - src/app/[lang]/settings/billing/components/ModulePurchaseResult.tsx
  - src/components/SubscriptionGuard.tsx
  - REPORT_PGR74-I18N.md
owns_source: "클로드 조사(레인 rebuild/pgr35-all HEAD fc78378b, node scripts/check_i18n.js 실측 EXIT 1). 동적 호출이 늘어난 파일은 7a1f1900 이후 PGR65D(9d7a6cc0)가 바꾼 ModuleLinksBox.tsx:19, :36, :49 / ModulePurchaseResult.tsx:36, :51 / SubscriptionGuard.tsx:49, :54. 빠진 키 32개의 출처는 PGR65D(ModuleLinksBox, ModulePurchaseResult, v2ModulePurchase.ts, ModuleAccessNotice.tsx, SubscriptionGuard)와 PGR69(PaymentStatementPrint.tsx, BillingHistoryContent.tsx) — 키를 사전에 넣는 것이라 그 파일들은 수정하지 않는다. MODULE_LINKS(src/lib/subscription/moduleLinks.ts:18-22)의 labelKey 4개도 ko.json 에 없다(node 로 확인)."
tests_checked: "문구를 단언하는 기존 시험(수정 금지, verify 포함): src/app/[lang]/settings/billing/components/__tests__/moduleLinksBox.ui.test.tsx, modulePurchaseResult.ui.test.tsx, src/components/common/__tests__/subscriptionGuardFlags.ui.test.tsx, moduleAccessNotice.ui.test.tsx, src/lib/subscription/moduleLinks.test.ts, src/lib/subscription/modulePurchaseView.test.ts. 이 시험들은 t 를 키 그대로 돌려주는 목으로 쓰므로 공용 함수로 바꿔도 결과 문자열이 같아야 한다."
verify: npm run check-i18n && npx tsc --noEmit -p . && npm run typecheck:strict && npx vitest run src/lib/subscription/catalogText.test.ts "src/app/[lang]/settings/billing/components/__tests__/moduleLinksBox.ui.test.tsx" "src/app/[lang]/settings/billing/components/__tests__/modulePurchaseResult.ui.test.tsx" src/components/common/__tests__/subscriptionGuardFlags.ui.test.tsx src/components/common/__tests__/moduleAccessNotice.ui.test.tsx src/components/common/__tests__/w4_shared.ui.test.tsx "src/app/[lang]/collaboration/__tests__/collaboration.ui.test.tsx" "src/app/[lang]/orders/imports/__tests__/imports.ui.test.tsx" "src/app/[lang]/orders/trade-docs/__tests__/lc.ui.test.tsx" "src/app/[lang]/orders/trade-docs/__tests__/trade-doc-detail.ui.test.tsx" "src/app/[lang]/orders/trade-docs/__tests__/trade-docs.ui.test.tsx" "src/app/[lang]/orders/trade-docs/__tests__/trade-realtime.ui.test.tsx" src/lib/subscription/moduleLinks.test.ts src/lib/subscription/modulePurchaseView.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR74-I18N 빠진 번역 키 36개 + 동적 t() 호출 상한 복구

## 확정 사실 (클로드 조사 끝 — 다시 조사하지 마라)
- 게이트: `scripts/check_i18n.js` 는 `src/locales/ko.json`(UTF-8, BOM 없음, 줄끝 CRLF, 키=한국어 원문, 값=한국어) 키와 코드의 `t('…')` 를 대조한다. 상한은 `scripts/harness/baseline.json`: maxMissingI18nKeys 0, maxDynamicI18nCalls 92. **baseline.json 은 고치지 않는다.**
- 지금 실측: 빠진 키 32개, 동적 호출 102개.
- 동적 호출이 늘어난 곳(전부 PGR65D):
  - `src/app/[lang]/settings/billing/components/ModuleLinksBox.tsx:19` `t(m.nameKey) !== m.nameKey ? t(m.nameKey) : m.name`
  - `ModuleLinksBox.tsx:36`, `:49` `t(l.labelKey)`
  - `src/app/[lang]/settings/billing/components/ModulePurchaseResult.tsx:36`(:19 과 같은 식), `:51` `t(link.labelKey)`
  - `src/components/SubscriptionGuard.tsx:49`(:19 과 같은 식), `:54` `m.descKey && t(m.descKey) !== m.descKey ? t(m.descKey) : m.desc`
- 모듈 카탈로그의 descKey(`mod.*.desc`)는 지금도 사전에 없어 m.desc 로 떨어진다(기존 동작, 이번 범위 밖).

## §0 할 일 1번: 실패하는 시험부터
새 파일 `src/lib/subscription/catalogText.test.ts`(60줄 이하)를 먼저 쓰고 §1 전에 돌려 실패(모듈 없음·키 없음)를 보고서에 적는다.

| 이름 | 호출 | 기대 |
|---|---|---|
| C1 | `catalogText((k) => k === 'mod.scm' ? 'SCM' : k, 'mod.scm', '대체')` | `'SCM'` |
| C2 | `catalogText((k) => k, 'no.such', '대체')` | `'대체'` |
| C3 | `const t = vi.fn((k: string) => k); catalogText(t, undefined, '대체')` | `'대체'`, `t` 호출 0회 |
| C4 | `MODULE_LINKS`(`@/lib/subscription/moduleLinks`)의 모든 labelKey 에 대해 `ko.json`(`import ko from '@/locales/ko.json'`)에 키가 있다 | 4개 전부 `toHaveProperty` |

## §1 구현 (이 줄들만)
1. 새 파일 `src/lib/subscription/catalogText.ts`:
   ```ts
   // 카탈로그 데이터(모듈·연결)의 키를 번역한다. 사전에 없으면 대체 문구. 동적 키 번역은 이 함수 한 곳에서만 한다.
   export function catalogText(t: (key: string) => string, key: string | undefined, fallback: string): string {
     if (!key) return fallback;
     const v = t(key);
     return v !== key ? v : fallback;
   }
   ```
2. 아래 7곳을 `catalogText` 로 바꾼다(import `@/lib/subscription/catalogText`). 결과 문자열은 지금과 같아야 한다:
   - `ModuleLinksBox.tsx:19` → `return m ? catalogText(t, m.nameKey, m.name) : id;`
   - `ModuleLinksBox.tsx:36`, `:49` 의 `t(l.labelKey)` → `catalogText(t, l.labelKey, l.labelKey)`
   - `ModulePurchaseResult.tsx:36` → `return m ? catalogText(t, m.nameKey, m.name) : id;`
   - `ModulePurchaseResult.tsx:51` 의 `t(link.labelKey)` → `catalogText(t, link.labelKey, link.labelKey)`
   - `SubscriptionGuard.tsx:49` → `const modName = m ? catalogText(t, m.nameKey, m.name) : locked;`
   - `SubscriptionGuard.tsx:54` → `<p>{m ? catalogText(t, m.descKey, m.desc) : ''}</p>`
3. `src/locales/ko.json` 맨 끝 항목 뒤에 아래 36개 키를 `"키": "키"`(값 = 키와 같은 한국어)로 추가한다. 기존 항목의 순서·값 변경 금지, BOM 금지, 줄끝 CRLF 유지, JSON 유효성 유지.
   - 연결 라벨 4: `주문→출하 자동 연결`, `출하→매출 전표 자동 연결`, `결재→발주 자동 연결`, `자재 부족→구매요청 연결`
   - 게이트가 보고한 32개: `node scripts/check_i18n.js` 출력의 `Missing key: "…"` 줄 전부를 그대로 옮긴다(클로드 실측 목록: 함께 쓰면 자동으로 연결돼요 / 이번 구매로 켜지는 연결 / 하나만 더 사면 켜지는 연결 / {module} 모듈을 추가하면 / {modules} 모듈이 열렸어요 / 지금 켜진 연결 / 해당 메뉴로 / 새로 추가할 모듈을 선택해 주세요. / 구독 정보를 불러오지 못했습니다. / 이번 결제 금액: {amount}원 (부가세 포함). 진행할까요? / 결제 확인에 실패했습니다. 잠시 후 새로고침해 주세요. / 결제가 완료되어 모듈이 열렸어요. / 결제를 확인하고 있어요. 잠시 후 새로고침해 주세요. / 결제가 승인되지 않았습니다. / 기간별 내역 PDF / 부분 환불 / 인쇄 / PDF 저장 / 시작일이 종료일보다 늦습니다 / 결제 내역서 / 결제 내역을 불러오지 못했습니다 / 이 기간에 결제 내역이 없습니다 / 결제가 2,000건을 넘어 최근 2,000건만 포함했습니다 / 결제일 / 결제 건수 / 부가가치세 / 환불된 결제는 목록에만 표시하고 합계에서 뺍니다. 부분 환불은 결제 승인 금액 기준입니다. / 결제가 정지되어 조회만 가능해요. / 이 기능은 사용 중인 모듈에 포함되어 있지 않아요. / 모듈 보기 / 결제가 정지되어 조회만 가능해요 / 결제 화면 / 이 기능은 {module} 모듈에 포함돼요). 키 문자열은 코드와 글자 하나까지 같아야 한다(마침표·공백 포함).

## 금지 (쉬운 길 이름으로)
- `scripts/harness/baseline.json` 상한 올리기, `scripts/check_i18n.js` 수정.
- `t(` 를 다른 이름 변수로 감싸 검사만 피하는 방식(예: `const tr = t; tr(key)`) — 공용 함수는 위 `catalogText` 하나만.
- 화면 문구를 하드코딩 한국어 JSX 로 바꾸기, 키 문자열 변경, 기존 UI 시험 수정.
- en/ja/zh.json 수정(이번 범위 밖).

## 완료 조건
- `scripts/check_i18n.js` exit 0, `src/components/SubscriptionGuard.tsx:49`·`:54` 와 `ModuleLinksBox.tsx:19` 가 catalogText 사용(빠진 키 0, 동적 호출 92 이하). 보고서에 전후 수치를 적는다.
- `src/lib/subscription/catalogText.test.ts` C1~C4 통과, 기존 UI 시험 그대로 통과.
- verify 전체 exit 0. 실패하면 고친 척하지 말고 실패와 오류를 보고서에 적고 멈춘다.
- 커밋: owns 파일만 `git add` 후 `fix(i18n): PGR74-I18N 빠진 번역 키 36개·동적 t() 상한 복구` 로 커밋. push 금지.
