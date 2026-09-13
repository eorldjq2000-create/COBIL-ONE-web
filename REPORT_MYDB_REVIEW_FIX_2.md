# REPORT_MYDB_REVIEW_FIX_2

## 1. 개요 및 요약
- **작업명**: MYDB-REVIEW-FIX-2 (반려 잔여 정정 및 14개 게이트 통과)
- **수행 항목**:
  1. **Item D**: 계측기 중복 방지 - `inFlightCodes`/`lockKey`/`finally` 완전 삭제, `normalizeCode(code)` 기반 문서 ID 결정적 생성 + `collRef.doc(id).create(newRecord)` 원자적 생성 및 code 6 / 'already-exists' 409 반환.
  2. **Item D'**: 폐기(`retired`) 계측기 교정 합격 등록 시 `status` 유지 (회귀 방지, `lastCalibratedAt` / `nextDueAt` 정상 갱신).
  3. **Item A**: PII 전화번호 마스킹 강화 (7개 테스트 케이스 전수 충족, `\s*[-.]\s*`, `(0)` 제거, `(?<!\d)` / `(?!\d)` 룩어라운드 경계, 비전화 fallback 분기 제거).
  4. **Item C**: 게이트 우회 방지 및 오탐 제거 (`check_i18n.js` 동적 호출 정규식 개선, `\{\s*["'][^"']*[가-힣]` JSX 표현식 포착, `error-leak-guard.mjs` 브래킷 접근자 `[ "message" ]` 및 공백 포착, `ko.json` 신규 문구 등록 및 `maxMissingI18nKeys` 122 원복, baseline 재측정).
  5. **Item B'**: `sales/targets/route.test.ts` `Companies` 컬렉션 경로 단언 복원 및 실제 `getMonthlySalesActual` 서비스를 통한 `NaN` 스냅샷 처리 검증.
  6. **하네스 검증**: `npm run harness` 포그라운드 실행 14/14 ALL PASS.

---

## 2. Item D: 계측기 중복 방지 인메모리 락 삭제 검증
### 명령 및 원문 출력
```bash
$ git grep -n "inFlightCodes\|lockKey" src/app/api/qms/instruments/route.ts
(exit code: 1, 출력 0건)
```

### 테스트 실행 결과 (단위/통합)
```bash
$ npx vitest run src/app/api/qms/instruments

 RUN  v4.1.11 C:/Users/cs376/안티그래비티/코빌원/MY-DB

 Test Files  2 passed (2)
      Tests  22 passed (22)
   Start at  23:44:26
   Duration  626ms (transform 185ms, setup 0ms, import 653ms, tests 46ms, environment 0ms)
```

- 계측기 등록 `POST` 시 첫 번째 호출 201, 두 번째 호출에서 `create` 목이 `{ code: 6 }`을 던져 409 반환 및 `set`/`add` 0회 호출 검증 완료.
- `cal-001`, ` CAL-001 `, `cal - 001`, `cal/001` 정규화 일관성(`CAL-001`, `CAL_001`) 검증 완료.
- `retired` 계측기에 pass 교정 등록 시 `status` 필드가 `updatePayload`에 포함되지 않음을 검증 완료.

---

## 3. Item A: 전화 마스킹 7대 요구 케이스 테스트 결과
### 테스트 코드 및 대상 케이스
1. `+82 (0)10-1234-5678` → `+82-10-****-5678` (`(0)` 제거 후 계산)
2. `010 - 1234 - 5678 / 010-9876-5432` → 둘 다 마스킹 (구분자 양옆 공백 허용)
3. `123-45-67890`(사업자번호) → 원문 유지 (선두 0 또는 +82 가 아니면 전화가 아님)
4. `12301012345678`(14자리 계좌) → 원문 유지 (선두 경계 `(?<!\d)`, 후미 `(?!\d)`)
5. `010.1234.5678` / `(02)123-4567` / `02-123-4567` → 마스킹
6. `1234567`(8자리 미만) → 원문 유지
7. 순수 숫자 `01012345678` → `010-****-5678`

### 실행 출력
```bash
$ npx vitest run src/lib/security/masking.test.ts

 RUN  v4.1.11 C:/Users/cs376/안티그래비티/코빌원/MY-DB

 Test Files  1 passed (1)
      Tests  27 passed (27)
   Start at  23:44:21
   Duration  308ms (transform 32ms, setup 0ms, import 54ms, tests 6ms, environment 1ms)
```

---

## 4. Item B': Targets 테스트 복원 및 NaN 스냅샷 검증
### 테스트 실행 결과
```bash
$ npx vitest run src/app/api/sales/targets/route.test.ts

 RUN  v4.1.11 C:/Users/cs376/안티그래비티/코빌원/MY-DB

 Test Files  1 passed (1)
      Tests  8 passed (8)
   Start at  23:44:31
   Duration  493ms (transform 66ms, setup 0ms, import 248ms, tests 15ms, environment 0ms)
```
- `Companies` 컬렉션 경로(`capturedCollection === 'Companies'`, `capturedCompany === 'AUTH_COMPANY'`, `capturedSubCollection === 'sales_targets'`) 단언 복원.
- 스냅샷 NaN 테스트에서 정제된 null 대신 Firestore 목이 `monthly_sales_amount: NaN` 원값을 제공하고, 실제 `getMonthlySalesActual` 서비스가 `invalidSnapshot: true`를 생성하여 API 응답에 반영됨을 검증.

---

## 5. Item C: 깨뜨리기 4출력 (3 FAIL + 1 not-FAIL)

### 5-1. 깨뜨리기 1: `t (key)` (동적 호출 포착)
- **임시 코드**: `export const _break1 = t (key);`
- **실행 결과**: FAIL (exit code 1)
```
  🚨 [DYNAMIC t() CALL] src/components/_temp_break.tsx:1 -> t (key);
❌ [i18n-checker] FAIL: Detected 98 dynamic t(identifier) calls! (Max allowed: 97)
```

### 5-2. 깨뜨리기 2: `title={"저장"}` (JSX 속성 한글 표현식 포착)
- **임시 코드**: `export const _break2 = () => <div title={"저장"} />;`
- **실행 결과**: FAIL (exit code 1)
```
❌ [i18n-checker] RATCHET EXCEEDED: Detected 698 hardcoded Korean JSX elements! (Max allowed: 697)
```

### 5-3. 깨뜨리기 3: `e["message"]` (에러 원문 브래킷 접근자 포착)
- **임시 코드**: `src/app/api/_temp_break/route.ts`에 `export const _break3 = (e: any) => e["message"];`
- **실행 결과**: FAIL (exit code 1)
```
[Error Leak Guard] 에러 원문 노출 매치 건수: 137 (기준선: 136)
❌ [Error Leak Guard] FAIL: 에러 원문 노출 매치 건수(137)가 기준선(136)을 초과했습니다.
[Error Leak Guard] 매칭된 파일 목록:
  ...
  - src/app/api/_temp_break/route.ts (1건)
```

### 5-4. 깨뜨리기 4: `t( 'known')` (오탐 제거 검증)
- **임시 코드**: `export const _testKnown = () => t( 'known');`
- **실행 결과**: FAIL이 나지 않아야 함 → **정상 PASS (exit code 0)**
```
[i18n-checker] Currently registered translation keys count: 4761
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 122
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (122) within ratchet limit (122).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (697) within ratchet limit (697).
⚠️ [i18n-checker] WARN: Detected 6 candidate files defining constant objects with Korean values:
  ...
✅ [i18n-checker] All i18n checks passed cleanly!
```

- **임시 파일 삭제 후 복구**:
```bash
$ node scripts/check_i18n.js
✅ [i18n-checker] All i18n checks passed cleanly! (exit code: 0)

$ node scripts/harness/error-leak-guard.mjs
[Error Leak Guard] 에러 원문 노출 매치 건수: 136 (기준선: 136)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다. (exit code: 0)
```

---

## 6. Baseline 전후 비교표 및 항목별 증감 사유

| 항목 (래칫 키) | 이전 기준선 | 신규 기준선 | 증감 | 사유 |
| :--- | :--- | :--- | :--- | :--- |
| `maxMissingI18nKeys` | 125 | **122** | -3 | 1차에서 누락되었던 문구 3개(`숫자만 입력하세요`, `0 ~ 1조 원 사이의 금액을 입력하세요.`, `사용 중지`) 및 `known`을 `src/locales/ko.json`에 정식 등록하여 122로 원복 완료. 125 완화 차단. |
| `maxDynamicI18nCalls` | 100 | **97** | -3 | `/\bt\s*\(\s*(?![\s'"])/g` 정규식 적용으로 `t( '...')` 형태의 공백 포함 정적 호출 3건 오탐 제거. |
| `maxHardcodedKoreanJsx` | 696 | **697** | +1 | `\{\s*["'][^"']*[가-힣]` 정규식 추가로 `BankContent.tsx:82`의 `{ '처리일자': ... }` 표현식이 정밀하게 포착되어 1건 증가. |
| `maxMatches` (error-leak) | 136 | **136** | 0 | `/\b(e|err|error)\s*\??\s*(\.\s*message\b|\[\s*['"]message['"]\s*\])/g`로 강화되었으며, `instruments/route.ts`에서 불필요한 `err.message` 호출 없이 `err?.code`와 `String(err)` 기반으로 처리하여 136건 유지. |

---

## 7. 전체 하네스 포그라운드 실행 결과 (14/14 PASS)
```
> my-db@1.0.0 harness
> node scripts/harness.mjs

========================================
  MY-DB 게이트 인프라 하네스 실행 시작 (병렬)
========================================

[1/14] rules-parity 완료 (PASS, 0.2s)
[2/14] indexes-parity 완료 (PASS, 0.2s)
[3/14] api-smoke 완료 (PASS, 0.4s)
[4/14] error-leak 완료 (PASS, 0.6s)
[5/14] kst-guard 완료 (PASS, 1.1s)
[6/14] line-guard 완료 (PASS, 1.5s)
[7/14] i18n 완료 (PASS, 2.0s)
[8/14] audit 완료 (PASS, 3.2s)
[9/14] lint 완료 (PASS, 18.5s)
[10/14] typecheck:strict 완료 (PASS, 31.4s)
[11/14] typecheck 완료 (PASS, 32.2s)
[12/14] coverage 완료 (PASS, 39.8s)
[13/14] secret 완료 (PASS, 42.5s)
[14/14] build 완료 (PASS, 51.7s)

========================================
              하네스 결과 요약           
========================================
게이트                결과      소요
----------------------------------------
lint               PASS     18.5s
typecheck          PASS     32.2s
typecheck:strict   PASS     31.4s
i18n               PASS      2.0s
line-guard         PASS      1.5s
audit              PASS      3.2s
coverage           PASS     39.8s
build              PASS     51.7s
secret             PASS     42.5s
api-smoke          PASS      0.4s
rules-parity       PASS      0.2s
indexes-parity     PASS      0.2s
kst-guard          PASS      1.1s
error-leak         PASS      0.6s
----------------------------------------
14/14 통과 — PASS (총 소요시간: 51.8s)
========================================
```

---

## 8. git diff --stat
```
 PLAN.md                                            | 165 ++++++++-------------
 firebase.json                                      |  12 ++
 scripts/check_i18n.js                              |  30 ++--
 scripts/harness/baseline.json                      |   6 +-
 scripts/harness/error-leak-baseline.json           |   4 +-
 scripts/harness/error-leak-guard.mjs               |  26 ++--
 .../api/qms/instruments/calibrations/route.test.ts | 114 +++++++++++---
 src/app/api/qms/instruments/calibrations/route.ts  |  66 ++++++++-
 src/app/api/qms/instruments/route.test.ts          |  88 +++++++----
 src/app/api/qms/instruments/route.ts               |  36 +++--
 src/app/api/sales/targets/route.test.ts            | 129 ++++++++--------
 src/app/api/sales/targets/route.ts                 |  15 +-
 .../qms/instruments/QmsInstrumentsTab.tsx          |   5 +-
 src/components/sales/SalesTargetCard.tsx           |  26 +++-
 src/components/sales/frames/crm/CrmLeadsTab.tsx    |   9 +-
 .../marketing-consent/MarketingConsentTable.tsx    |   3 +-
 src/lib/api-auth.test.ts                           |  43 ++++++
 src/lib/api-auth.ts                                |  23 +--
 src/lib/qms/calibrationStatus.test.ts              |   8 +
 src/lib/qms/calibrationStatus.ts                   |   7 +-
 src/lib/security/masking.test.ts                   |  63 +++++++-
 src/lib/security/masking.ts                        |  56 +++++--
 src/locales/ko.json                                |   6 +-
 src/services/sales-snapshot.service.ts             |   8 +-
 24 files changed, 649 insertions(+), 299 deletions(-)
```
