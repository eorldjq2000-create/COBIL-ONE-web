# REPORT_PGR76-TOKUI: AI 토큰 구매 화면 서버 견적·결제 준비 전환

## 1. 개요
PGR76-TOKUI 작업은 브라우저에서 토큰 가격을 계산해 레거시 엔드포인트(`/api/portone/prepare-token-purchase`)로 전송하던 방식을, 서버 결제 정보(`serverRights`)를 보유한 테넌트에 대해 PGR70 서버 엔드포인트(`GET /api/v2/billing/tokens/quote`, `POST /api/v2/billing/tokens/prepare`, `POST /api/v2/billing/payments/verify`)를 호출하는 방식으로 전환하고 화면에 실시간 서버 견적(공급가, 부가세, 할인율, 합계, 더 저렴한 수량 제안) 및 현재 잔액을 노출하는 작업입니다. 서버 결제 정보가 없는 테넌트는 기존 레거시 경로를 온전히 유지합니다.

---

## 2. §0 선행 실패 증적 (TDD Red Phase)
구현 전 단위 테스트 2종(`v2TokenPurchase.test.ts`, `tokenQuoteSummary.ui.test.tsx`)을 작성한 후 선행 실행하여 모듈 부재(`Cannot find module`) 에러로 실패함을 확인하였습니다.

```
 RUN  v4.1.12 A:/lanes/pgr76-tokui

 ❯ src/app/[lang]/settings/billing/components/v2TokenPurchase.test.ts (0 test)

⎯⎯⎯⎯⎯⎯ Failed Suites 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/app/[lang]/settings/billing/components/v2TokenPurchase.test.ts [ src/app/[lang]/settings/billing/components/v2TokenPurchase.test.ts ]
Error: Cannot find module '/src/app/[lang]/settings/billing/components/v2TokenPurchase' imported from A:/lanes/pgr76-tokui/src/app/[lang]/settings/billing/components/v2TokenPurchase.test.ts
 ❯ src/app/[lang]/settings/billing/components/v2TokenPurchase.test.ts:4:1
      2| import { toast } from 'sonner';
      3| import { V2Error } from '@/lib/v2/client';
      4| import { chargeTokensV2, fetchTokenQuote, runV2TokenPurchase } from '.…
       | ^
      5|
      6| const { mockV2Fetch } = vi.hoisted(() => ({

 Test Files  1 failed (1)
      Tests  no tests
   Duration  323ms
```

---

## 3. 작업 파일 및 변경 라인

| 파일 | 변경 유형 | 라인/범위 | 내용 |
|---|---|---|---|
| `src/app/[lang]/settings/billing/components/v2TokenPurchase.ts` | 신규 생성 | 1-111 | `fetchTokenQuote`, `runV2TokenPurchase`, `chargeTokensV2` 구현 |
| `src/app/[lang]/settings/billing/components/v2TokenPurchase.test.ts` | 신규 생성 | 1-150 | T1~T8, Q1, C1 테스트 케이스 10건 |
| `src/app/[lang]/settings/billing/components/TokenQuoteSummary.tsx` | 신규 생성 | 1-140 | `useTokenQuote` 디바운스 훅 및 견적/잔액/할인율/대체수량 UI |
| `src/app/[lang]/settings/billing/components/__tests__/tokenQuoteSummary.ui.test.tsx` | 신규 생성 | 1-104 | U1~U5 UI 동작 및 상호작용 검증 |
| `src/app/[lang]/settings/billing/components/tabs/AiTokenPurchaseTab.tsx` | 수정 | 9, 22, 102-153 | `serverTokens` prop 추가 및 조건부 `TokenQuoteSummary` 렌더링 |
| `src/app/[lang]/settings/billing/components/BillingPageContent.tsx` | 수정 | 188 | `serverTokens={serverRights ? { balance: Number(serverRights.aiTokenBalance ?? 0) } : null}` 주입 |
| `src/app/[lang]/settings/billing/components/useBillingPaymentActions.ts` | 수정 | 8, 44, 172 | `chargeTokensV2` import, `tokenKeyRef` 선언, `if (serverRights) await chargeTokensV2(...)` 분기 |
| `src/app/[lang]/settings/billing/components/useBillingPaymentActions.test.ts` | 수정 | 3, 7, 178-191 | `chargeTokensV2` mock 및 PGR76 신규 테스트 추가 |
| `src/locales/ko.json` | 수정 | 11293-11299 | 누락된 i18n 번역 키 6종 추가 |

---

## 4. 파일별 줄 수 검증 (200줄 래칫 제한 준수)

| 파일 | 실제 줄 수 | 기준선/상한 | 판정 |
|---|---|---|---|
| `src/app/[lang]/settings/billing/components/v2TokenPurchase.ts` | 111줄 | 120줄 이하 | PASS |
| `src/app/[lang]/settings/billing/components/v2TokenPurchase.test.ts` | 150줄 | 150줄 이하 | PASS |
| `src/app/[lang]/settings/billing/components/TokenQuoteSummary.tsx` | 140줄 | 150줄 이하 | PASS |
| `src/app/[lang]/settings/billing/components/__tests__/tokenQuoteSummary.ui.test.tsx` | 104줄 | 130줄 이하 | PASS |
| `src/app/[lang]/settings/billing/components/tabs/AiTokenPurchaseTab.tsx` | 158줄 | 200줄 이하 | PASS |
| `src/app/[lang]/settings/billing/components/useBillingPaymentActions.ts` | 199줄 | 200줄 이하 | PASS |
| `src/app/[lang]/settings/billing/components/useBillingPaymentActions.test.ts` | 192줄 | 200줄 이하 | PASS |
| `src/app/[lang]/settings/billing/components/BillingPageContent.tsx` | 200줄 | 200줄 이하 | PASS |

- `node scripts/harness/line-guard.mjs` 검사 결과: 200줄 초과 파일 0개 (PASS)
- BOM 검사: 대상 파일 전체 UTF-8 No BOM 확인 완료

---

## 5. 추가된 `src/locales/ko.json` 번역 키 목록

`node scripts/check_i18n.js` 출력에 따라 다음 6종의 키를 `ko.json` 최하단에 추가하였습니다:
```json
  "견적을 불러오지 못했습니다.": "견적을 불러오지 못했습니다.",
  "현재 잔액 {n}개": "현재 잔액 {n}개",
  "{n}개를 사면 할인이 커져 오히려 더 싸요.": "{n}개를 사면 할인이 커져 오히려 더 싸요.",
  "{n}개로 바꾸기": "{n}개로 바꾸기",
  "견적을 불러오는 중이에요.": "견적을 불러오는 중이에요.",
  "{n}개 토큰이 충전되었어요.": "{n}개 토큰이 충전되었어요."
```

---

## 6. Verify 전체 파이프라인 검증 결과 (Exit 0)

PLAN.md에 명시된 다음 복합 검증 명령을 전체 실행하여 모두 성공(Exit 0)하였습니다:

1. `npm run check-i18n` -> PASS (Missing keys 0)
2. `npx tsc --noEmit -p .` -> PASS (Exit 0, 0 에러)
3. `npm run typecheck:strict` -> PASS (Exit 0, 0 에러)
4. Vitest 테스트 스위트 -> PASS:
   - `v2TokenPurchase.test.ts`: T1~T8, Q1, C1 (10 passed)
   - `tokenQuoteSummary.ui.test.tsx`: U1~U5 (5 passed)
   - `useBillingPaymentActions.test.ts`: 기존 6개 + PGR76 1개 (7 passed)
   - `useBillingPaymentActions.v2.test.ts`: (1 passed)
   - 기타 과금/구독 UI 테스트 (26 passed)
5. `node scripts/harness/line-guard.mjs` -> PASS (0 files over 200)
6. `node scripts/harness/modal-portal-guard.mjs` -> PASS (0 unportaled modal elements)
7. `node scripts/harness/view-inline-guard.mjs` -> PASS (0 violations)
8. `node scripts/harness/direct-fetch-ratchet.mjs` -> PASS (117 <= 129)
9. `npm run lint` -> PASS (0 errors, 220 warnings <= 220)
