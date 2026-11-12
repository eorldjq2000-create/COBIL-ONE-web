---
intent: "PGR77-MODSRV: PGR65D 서버 후속 2건 + PGR76 검수 흠 1건 묶음. ① me/flags 가 읽기 전용 상태를 돌려주지 않아 결제 정지 회사의 '조회만 가능' 띠가 쓰기 요청이 403 으로 막힌 뒤에야 뜬다 → readOnly 를 돌려주고 화면 진입 때부터 띄운다. ② rights 응답에 planVersionId 가 없어 모듈 구매가 구독 행을 한 번 더 조회한다 → rights 에 넣고 있으면 그 조회를 건너뛴다. ③ 결제 확인 창에서 취소한 뒤 수량·모듈을 바꿔 재시도하면 이전 멱등 키를 재사용해 첫 재시도가 409 로 거절된다 → 취소 때 키를 비운다"
risk: medium
base: "167cebad"
bundle: "PGR65D 서버 후속(open 1·4번)과 PGR76 검수 흠을 한 계약으로 묶었다. open 2번(v2 prepare 쿠폰·좌석·자동결제)·3번(skippedLinks 알림)은 범위가 커서 따로 한다"
owns:
  - src/server/auth/readFeatureFlags.ts
  - tests/pg/w4_c_integration.test.ts
  - src/contexts/FeatureFlagContext.tsx
  - src/components/common/ModuleAccessNotice.tsx
  - src/components/common/__tests__/moduleAccessNotice.ui.test.tsx
  - src/server/billing/profile.ts
  - src/lib/v2/profile.ts
  - tests/pg/w4_b_rights.test.ts
  - src/lib/subscription/modulePurchaseView.ts
  - src/app/[lang]/settings/billing/components/v2ModulePurchase.ts
  - src/app/[lang]/settings/billing/components/useBillingPaymentActions.v2.test.ts
  - src/app/[lang]/settings/billing/components/v2TokenPurchase.ts
  - src/app/[lang]/settings/billing/components/v2TokenPurchase.test.ts
  - REPORT_PGR77-MODSRV.md
owns_source: "클로드 조사(레인 rebuild/pgr35-all HEAD 167cebad). readFeatureFlags 호출부는 src/app/api/v2/me/flags/route.ts:20 하나, 그 응답을 읽는 곳은 src/contexts/FeatureFlagContext.tsx:83 하나. 응답을 toEqual 로 단언하는 시험은 tests/pg/w4_c_integration.test.ts:29, :36 둘(wl4_modules.test.ts:208 은 modules 만 본다). 읽기 전용 띠는 src/components/common/ModuleAccessNotice.tsx:35 하나. billing/profile.ts 의 readProfileSubscription 호출부는 src/server/billing/rights.ts:3 하나이고 반환 타입은 src/lib/v2/profile.ts:16-24 subscriptionSchema. 같은 스키마를 me/profile 경로(src/server/auth/profileSubscription.ts)도 쓰므로 새 칸은 optional. planVersionId 를 쓰는 화면은 v2ModulePurchase.ts:64-69 하나. RightsView 는 src/lib/subscription/modulePurchaseView.ts:4-7. 확인 창은 v2ModulePurchase.ts:93, v2TokenPurchase.ts:57. 읽기 전용 전환 DB 함수는 db/migrations/0060_module_purchase.sql:134-139 이고 늘 켜짐 5개(C, B, Z, X, AD)는 바꾸지 않는다."
tests_checked: "toEqual 갱신 대상(새 칸 추가만, 다른 값 변경 금지): tests/pg/w4_c_integration.test.ts:29, :36. 지킬 시험: tests/pg/wl4_modules.test.ts, tests/pg/pgr65b_module_gate.test.ts(READ_ONLY 403), tests/pg/me_profile.test.ts:97(toMatchObject), tests/pg/w4_b_rights.test.ts 전체, src/app/[lang]/settings/billing/components/useBillingPaymentActions.v2.test.ts H1~H9(serverRights 에 planVersionId 가 없으므로 지금처럼 구독 행 조회를 탄다), src/components/common/__tests__/moduleAccessNotice.ui.test.tsx N1 이하, src/app/[lang]/settings/billing/components/v2TokenPurchase.test.ts 전체."
verify: npm run check-i18n && npx tsc --noEmit -p . && npm run typecheck:strict && npx vitest run src/components/common/__tests__/moduleAccessNotice.ui.test.tsx src/components/common/__tests__/subscriptionGuardFlags.ui.test.tsx src/components/common/__tests__/w4_shared.ui.test.tsx "src/app/[lang]/settings/billing" src/components/auth/__tests__/AuthProvider.ui.test.tsx && npx vitest run -c vitest.pg.config.mts tests/pg/w4_c_integration.test.ts tests/pg/wl4_modules.test.ts tests/pg/w4_b_rights.test.ts tests/pg/w4_b_http.test.ts tests/pg/me_profile.test.ts tests/pg/pgr65b_module_gate.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/error-leak-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR77-MODSRV 읽기 전용 플래그·rights planVersionId·확인 취소 시 키 초기화

## 확정 사실 (클로드 조사 끝 — 다시 조사하지 마라)
- `src/server/auth/readFeatureFlags.ts:9-21` 은 `{ flags, status, modules }` 만 돌려준다(두 갈래 :15, :20). `app.company_feature_module.access_mode` 는 'ON' | 'READ_ONLY'(db/migrations/0060_module_purchase.sql:5)이고, 결제 정지 때 늘 켜짐 5개(C, B, Z, X, AD)를 뺀 행만 READ_ONLY 로 바뀐다(:134-139).
- `src/contexts/FeatureFlagContext.tsx:32-40` responseSchema 는 `.passthrough()` 라 새 칸을 넣어도 지금 파싱은 깨지지 않는다.
- 띠는 `ModuleAccessNotice.tsx:11` 의 `readOnly` 상태가 `cobil:module-read-only` 이벤트로만 켜진다(:14-17, :35).
- `src/server/billing/profile.ts:13-25` 쿼리는 `s.plan_version_id` 를 고르지 않고, 반환(:72-82)에도 없다.
- 줄 수 상한: 모든 파일 200줄 이하(`scripts/harness/baseline.json` maxFilesOver200 = 0). 지금 FeatureFlagContext.tsx 147, w4_b_rights.test.ts 169, useBillingPaymentActions.v2.test.ts 164, v2TokenPurchase.test.ts 149.

## §0 할 일 1번: 실패하는 시험부터
아래 시험을 먼저 쓰고 §1 전에 돌려 실패를 보고서에 적는다.

| 이름 | 파일 | 준비·호출 | 기대 |
|---|---|---|---|
| F1 | `tests/pg/w4_c_integration.test.ts` 새 it `'읽기 전용 모듈이 있으면 readOnly true, 늘 켜짐 모듈만이면 false'` | `env.admin.query("INSERT INTO app.company_feature_module (company_id, module_id, enabled, access_mode, updated_at) VALUES ($1, 'C', true, 'READ_ONLY', clock_timestamp()) ON CONFLICT (company_id, module_id) DO UPDATE SET access_mode = 'READ_ONLY'", [env.seed.companyAId])` 후 `flags()` | `(await res.json()).readOnly === false` |
| F2 | 같은 it 이어서 | 같은 방식으로 module_id `'I'` 행을 READ_ONLY 로 넣은 뒤 `flags()` | `readOnly === true`. it 끝에서 두 행을 `access_mode = 'ON'` 으로 되돌린다(다른 시험 영향 0) |
| F3 | `tests/pg/w4_c_integration.test.ts:29`, `:36` | 기존 단언 객체에 `readOnly: false` 한 칸만 더한다 | 통과 |
| P1 | `tests/pg/w4_b_rights.test.ts` 시험 1(:22-) | `:65` 다음 줄에 `expect(rights.subscription?.planVersionId).toBe(planId);` | 통과 |
| N2 | `src/components/common/__tests__/moduleAccessNotice.ui.test.tsx` | 파일 위에 `const flagState = vi.hoisted(() => ({ readOnly: false }));` 와 `vi.mock('@/contexts/FeatureFlagContext', () => ({ useFeatureFlags: () => flagState }));` 추가. 새 it `'N2 me/flags readOnly 이면 이벤트 없이도 띠를 보인다'`: `flagState.readOnly = true` 후 render | `screen.getByTestId('module-read-only-banner')` 존재, `toast.error` 0회(진입 때는 토스트를 띄우지 않는다). 끝에 `flagState.readOnly = false` |
| M1 | `src/app/[lang]/settings/billing/components/useBillingPaymentActions.v2.test.ts` 새 it `'H10 rights 에 planVersionId 가 있으면 구독 행을 조회하지 않는다'` | `serverRights: { ...R_ACTIVE, subscription: { ...R_ACTIVE.subscription, planVersionId: 'pv-9' } }`, `selectedModules: { core: true, sales: true, scm: true }` 로 `handleSubscribe()` | v2Fetch 첫 인자 목록이 `['/api/v2/billing/payments/prepare', '/api/v2/billing/payments/verify']`; prepare 본문(`JSON.parse(call[1].body)`)의 `planVersionId === 'pv-9'` |
| M2 | 같은 파일 새 it `'H11 확인 취소 뒤 재시도는 새 멱등 키'` | 한 번 얻은 `handleSubscribe` 로 `mocks.confirm.mockReturnValueOnce(false)` 후 1회, 다시 1회(confirm true) 호출 | prepare 호출 두 번의 `call[1].headers['Idempotency-Key']` 가 서로 다르다 |
| K1 | `src/app/[lang]/settings/billing/components/v2TokenPurchase.test.ts` T3(:59-69) | 끝에 `expect(attemptKeyRef.current).toBeNull();` 한 줄 추가(기존 단언 유지) | 통과 |

## §1 구현 (이 범위만)
1. `src/server/auth/readFeatureFlags.ts`
   - `:10` 다음에 `const ro = await client.query<{ read_only: boolean }>("SELECT EXISTS (SELECT 1 FROM app.company_feature_module WHERE company_id = $1 AND access_mode = 'READ_ONLY' AND module_id NOT IN ('C', 'B', 'Z', 'X', 'AD')) AS read_only", [companyId]); const readOnly = ro.rows[0]?.read_only === true;`
   - `:15` 반환을 `{ flags: {}, status: 'absent' as const, modules, readOnly }`, `:20` 반환을 `{ flags, status: 'configured' as const, modules, readOnly }` 로.
2. `src/contexts/FeatureFlagContext.tsx`
   - `FeatureFlagState`(:8-15)에 `readOnly?: boolean;`, `defaultState`(:19-30)에 `readOnly: false,`
   - responseSchema(:32-40)에 `readOnly: z.boolean().optional(),`
   - 내부 state 타입·초기값(:60-70)에 `readOnly: boolean` / `readOnly: false`, 성공 setState(:88-93)에 `readOnly: result.readOnly === true`, 실패 setState(:96-101)에 `readOnly: false`
   - value(useMemo, :119-)에 `readOnly: isReady && state.readOnly,`
3. `src/components/common/ModuleAccessNotice.tsx`
   - `import { useFeatureFlags } from '@/contexts/FeatureFlagContext';`, 컴포넌트 안 `const { readOnly: flagReadOnly } = useFeatureFlags();`
   - `:35` 을 `if (!readOnly && !flagReadOnly) return null;` 로. 이벤트 토스트 동작(:14-17)은 그대로.
4. `src/lib/v2/profile.ts:16-24` subscriptionSchema 에 `planVersionId: z.uuid().optional(),` 한 칸.
5. `src/server/billing/profile.ts` — 쿼리 SELECT 목록(:14)에 `s.plan_version_id,` 를 더하고 반환 객체(:72-82)에 `planVersionId: row.plan_version_id,` 한 줄. `src/server/auth/profileSubscription.ts` 는 수정 금지(optional 이라 그대로 맞는다).
6. `src/lib/subscription/modulePurchaseView.ts:5` subscription 타입에 `planVersionId?: unknown;` 추가.
7. `src/app/[lang]/settings/billing/components/v2ModulePurchase.ts`
   - `:64-69` 을: `let planVersionId: string; if (typeof sub.planVersionId === 'string') { planVersionId = sub.planVersionId; } else { const row = await v2Fetch<{ plan_version_id?: unknown }>(resourcePath('subscriptions', sub.id as string)); if (typeof row?.plan_version_id !== 'string') { toast.error(a.t('구독 정보를 불러오지 못했습니다.')); return; } planVersionId = row.plan_version_id; }` 로(옛 조회 경로는 남긴다 — rights 가 옛 응답일 때 쓴다).
   - `:93` 을 `if (!window.confirm(confirmMsg)) { a.attemptKeyRef.current = null; return; }`
8. `src/app/[lang]/settings/billing/components/v2TokenPurchase.ts:57` 을 `if (!window.confirm(confirmMsg)) { a.attemptKeyRef.current = null; return; }`

## 금지 (쉬운 길 이름으로)
- `readCompanyModules`(src/server/modules/readModules.ts) 반환 형태 변경 — 모듈 판정 여러 곳이 쓴다.
- 늘 켜짐 5개를 빼는 조건 생략(빼지 않으면 늘 켜짐 행만 READ_ONLY 인 회사가 띠를 보게 된다).
- 진입 때 readOnly 로 토스트 띄우기(띠만), 이벤트 토스트 제거.
- `subscriptionSchema` 의 새 칸을 필수로 만들기, `profileSubscription.ts`·`me_profile.test.ts` 수정.
- v2ModulePurchase 의 구독 행 조회 경로 삭제, 기존 단언 수정·삭제·skip(위 F3·K1 처럼 칸·줄을 더하는 것만 허용).
- 200줄 넘기기, 줄 이어 붙이기(한 줄 400자 넘기 금지).

## 완료 조건
- `src/server/auth/readFeatureFlags.ts:15`·`:20` 두 반환 모두 readOnly 를 담고, F1~F3·P1·N2·M1·M2·K1 통과, 기존 시험 그대로 통과.
- verify 전체 exit 0. 실패하면 고친 척하지 말고 실패 시험과 오류를 보고서에 적고 멈춘다.
- 보고서 `REPORT_PGR77-MODSRV.md`: §0 선행 실패 증적, 바꾼 파일:줄, 파일별 줄 수(200 이하), verify 결과.
- 커밋: owns 파일만 `git add` 후 `feat(modules): PGR77-MODSRV 읽기 전용 플래그·rights planVersionId·확인 취소 키 초기화` 로 커밋. push 금지.
