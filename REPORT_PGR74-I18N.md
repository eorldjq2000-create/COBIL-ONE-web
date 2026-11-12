# REPORT: PGR74-I18N 빠진 번역 키 36개 + 동적 t() 호출 상한 복구

## 1. 작업 개요
- **목표**: PGR65D 및 PGR69에서 발생한 i18n 게이트 위반 복구
  - ko.json에 누락된 번역 키 36개(게이트 검출 32개 + 모듈 연결 라벨 4개) 추가
  - 동적 `t(m.nameKey)`, `t(m.descKey)`, `t(l.labelKey)` 호출을 공용 함수 `catalogText`로 일원화하여 동적 호출 수 상한(92개) 이하로 복원
- **작업 기준선**: baseline.json 변경 없음, BOM 없음, 줄끝 CRLF 유지, 200줄 래칫 준수

---

## 2. 수정한 파일 목록 (`owns` 범위 확인)
모든 변경 파일은 `PLAN.md`의 `owns` 목록 내에 100% 일치합니다.

1. `src/locales/ko.json` (36개 키 추가, CRLF 유지, BOM 없음)
2. `src/lib/subscription/catalogText.ts` (신규 공용 함수 생성, 6줄)
3. `src/lib/subscription/catalogText.test.ts` (신규 단위 테스트, 27줄)
4. `src/app/[lang]/settings/billing/components/ModuleLinksBox.tsx` (catalogText 적용)
5. `src/app/[lang]/settings/billing/components/ModulePurchaseResult.tsx` (catalogText 적용)
6. `src/components/SubscriptionGuard.tsx` (catalogText 적용)
7. `REPORT_PGR74-I18N.md` (본 보고서)

---

## 3. §0 선행 실패 테스트 결과 (TDD 증적)
구현 전 `src/lib/subscription/catalogText.test.ts` 선행 작성 후 실행:
```
 FAIL  src/lib/subscription/catalogText.test.ts [ src/lib/subscription/catalogText.test.ts ]
Error: Cannot find module './catalogText' imported from A:/lanes/pgr74-i18n/src/lib/subscription/catalogText.test.ts
 ❯ src/lib/subscription/catalogText.test.ts:2:1
      1| import { describe, it, expect, vi } from 'vitest';
      2| import { catalogText } from './catalogText';
       | ^
```
- 사전 구현 전 모듈 부재로 정상 실패 확인.

---

## 4. i18n 게이트 전후 수치 비교
`node scripts/check_i18n.js` / `npm run check-i18n` 실행 결과:

| 항목 | 작업 전 (초기) | 작업 후 (최종) | 상한 (래칫 기준선) | 상태 |
|---|---|---|---|---|
| 등록 번역 키 개수 | 11,196 | 11,232 (+36) | - | 정상 |
| 누락된 키 (Missing keys) | **32개** (초과) | **0개** | 0개 | **PASS** |
| 동적 t(식) 호출 (Dynamic calls) | **102개** (초과) | **92개** | 92개 | **PASS** |
| 하드코딩 한국어 JSX | 403개 | 403개 | 466개 | **PASS** |
| i18n 게이트 exit code | **1 (FAIL)** | **0 (PASS)** | 0 | **PASS** |

---

## 5. 검증 실행 결과 (전체 포그라운드 실행)
1. `npm run check-i18n`: **exit 0 (PASS)**
2. `npx tsc --noEmit -p .`: **exit 0 (PASS)**
3. `npm run typecheck:strict`: **exit 0 (PASS)**
4. `npx vitest run src/lib/subscription/catalogText.test.ts`: **exit 0 (4 passed)**
   - C1: translates known key (PASS)
   - C2: falls back when untranslated (PASS)
   - C3: skips translation function when key is undefined (PASS)
   - C4: all MODULE_LINKS labelKey exist in ko.json (PASS)
5. 기존 UI 테스트: **exit 0 (4 files, 15 passed)**
   - `moduleLinksBox.ui.test.tsx`
   - `modulePurchaseResult.ui.test.tsx`
   - `subscriptionGuardFlags.ui.test.tsx`
   - `moduleAccessNotice.ui.test.tsx`
6. `node scripts/harness/line-guard.mjs`: **exit 0 (PASS, 0 violations)**
7. `node scripts/harness/modal-portal-guard.mjs`: **exit 0 (PASS, 0 unportaled)**
8. `node scripts/harness/view-inline-guard.mjs`: **exit 0 (PASS, 0 violations)**
9. `npm run lint`: **exit 0 (PASS, errors=0)**

---

## 6. 결론
계획된 모든 작업이 완벽히 완료되었으며 부작용이나 동작 변경 없이 게이트 요구조건(Missing keys 0, Dynamic calls <= 92)을 만족합니다.
