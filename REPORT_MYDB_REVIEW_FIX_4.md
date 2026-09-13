# REPORT_MYDB_REVIEW_FIX_4

## 1. 개요 및 작업 요약
- **목표**: MY-DB 3차 opus 검수 반려 항목 4건(P1 전화 마스킹 꼬리 룩어헤드, P2-6 calibrations NaN 무음 실패, P2-5 error-leak 정규식 오탐 및 깨뜨리기 검증, P2-7 4로케일 신규 키 동기화) 완전 해결
- **원칙 준수**:
  - `owns` 외 파일 일체 무수정
  - `second-brain` 접근 없음
  - 시스템 소프트웨어 설치 없음
  - `git commit/push/reset/stash/checkout` 일체 미실행
  - 모든 verify 및 하네스 포그라운드 실행 및 완료 대기
  - `npm run harness` 14/14 전 게이트 통과 (exit code 0)

---

## 2. 1. 마스킹 꼬리 경계 (P1) 결과
### 변경 내용
- 선두 룩비하인드: `(?<![\dA-Za-z@.])` (이메일 및 영문/도메인 내 숫자열 마스킹 제외)
- 꼬리 룩어헤드: `(?![-.]?\d)` (공백 뒤 새 전화번호 토큰 허용, 하이픈/점으로 이어지는 번호만 거부)
- 파일: `src/lib/security/masking.ts`, `src/lib/security/masking.test.ts`

### 7대 요구 케이스 테스트 결과
```text
 RUN  v4.1.11 C:/Users/cs376/안티그래비티/코빌원/MY-DB

 ✓ src/lib/security/masking.test.ts (36 tests) 7ms

 Test Files  1 passed (1)
      Tests  36 passed (36)
   Start at  00:26:43
   Duration  293ms (transform 33ms, setup 0ms, import 55ms, tests 7ms, environment 0ms)
```

#### 세부 7케이스 단언 내역
1. `'010-1234-5678 010-9876-5432'` → `'010-****-5678 010-****-5432'` (둘 다 마스킹 PASS)
2. `'02-123-4567 010-1234-5678'` → `'02-****-4567 010-****-5678'` (둘 다 마스킹 PASS)
3. `'010-1234-5678 2번'` → `'010-****-5678 2번'` (마스킹 + ' 2번' 유지 PASS)
4. `'010-1234-5678-9'` → `'010-1234-5678-9'` (원문 유지 PASS)
5. `'010 1234 5678'` → `'010-****-5678'` (마스킹 PASS)
6. `'ID 007-1234-5678'` → `'ID 007-****-5678'` (007 시작 마스킹 고정 PASS)
7. `'a0101234567@x.com'` → `'a0101234567@x.com'` (이메일 내 숫자열 원문 유지 PASS)

---

## 3. 2. NaN 무음 실패 (P2-6) 결과
### 변경 내용
- `src/app/api/qms/instruments/calibrations/route.ts`:
  `existingLastCalTime` 계산 시 `toDate()` 함수, `Date` 인스턴스, `seconds` 필드(`seconds * 1000`), 문자열/숫자를 모두 검사하고, 미매칭이거나 `Number.isNaN`인 경우 0으로 fallback하여 최신 교정일 업데이트가 정상 수행되도록 수정.
- 파일 크기 200줄 래칫 준수: `route.ts` 194줄, `route.test.ts` 186줄 유지.
- 테스트 추가: `lastCalibratedAt: { seconds: 1 }` 객체 입력 시 `updatePayload` 생성 및 정상 갱신 단언.

### 테스트 실행 출력
```text
 RUN  v4.1.11 C:/Users/cs376/안티그래비티/코빌원/MY-DB

 ✓ src/app/api/qms/instruments/calibrations/route.test.ts (14 tests) 17ms

 Test Files  1 passed (1)
      Tests  14 passed (14)
   Start at  00:30:18
   Duration  488ms (transform 66ms, setup 0ms, import 244ms, tests 17ms, environment 0ms)
```

---

## 4. 3. error-leak 오탐 방지 및 깨뜨리기 검증 (P2-5)
### 변경 내용
- 정규식 업데이트 (`scripts/harness/error-leak-guard.mjs`):
  `/\b(e|err|error)\s*(\?\.|\.)\s*(message\b|\[\s*['"]message['"]\s*\])|\b(e|err|error)\s*\[\s*['"]message['"]\s*\]/g`
  (점/옵셔널 체이닝 필수, 대괄호 프로퍼티 접근은 점 없이 허용, 주석 및 `emessage` 오탐 완전 배제)
- 기준선 재측정: 136건 유지 (통과)

### 🔴 깨뜨리기 3가지 검증 원문 출력

#### (1) `e?.message` 포함 시 → FAIL (137 > 136)
```text
[Error Leak Guard] 에러 원문 노출 매치 건수: 137 (기준선: 136)
❌ [Error Leak Guard] FAIL: 에러 원문 노출 매치 건수(137)가 기준선(136)을 초과했습니다.
[Error Leak Guard] 매칭된 파일 목록:
  ... (기존 파일 58개 목록) ...
  - src/app/api/__temp_leak__/route.ts (1건)
```
(Exit Code: 1)

#### (2) `err["message"]` 포함 시 → FAIL (137 > 136)
```text
[Error Leak Guard] 에러 원문 노출 매치 건수: 137 (기준선: 136)
❌ [Error Leak Guard] FAIL: 에러 원문 노출 매치 건수(137)가 기준선(136)을 초과했습니다.
[Error Leak Guard] 매칭된 파일 목록:
  ... (기존 파일 58개 목록) ...
  - src/app/api/__temp_leak__/route.ts (1건)
```
(Exit Code: 1)

#### (3) `// error message 노출 금지` 주석 포함 시 → FAIL 아님 (136 <= 136 PASS)
```text
[Error Leak Guard] 에러 원문 노출 매치 건수: 136 (기준선: 136)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
```
(Exit Code: 0)

---

## 5. 4. 4로케일 (P2-7) 반영 결과
### 반영 키 및 번역
- `숫자만 입력하세요`:
  - en: `Numbers only`
  - ja: `数字のみ入力してください`
  - zh: `请只输入数字`
- `0 ~ 1조 원 사이의 금액을 입력하세요.`:
  - en: `Enter an amount between 0 and 1 trillion KRW.`
  - ja: `0〜1兆ウォンの範囲で入力してください。`
  - zh: `请输入 0 至 1 万亿韩元之间的金额。`
- `사용 중지`:
  - en: `Out of service`
  - ja: `使用停止`
  - zh: `停用`

### 로케일 diff --stat 출력
```text
$ git diff --stat src/locales
 src/locales/en.json | 5 ++++-
 src/locales/ja.json | 5 ++++-
 src/locales/ko.json | 5 ++++-
 src/locales/zh.json | 5 ++++-
 4 files changed, 16 insertions(+), 4 deletions(-)
```

---

## 6. 전체 git diff --stat
```text
$ git diff --stat
 .agents/rules/handoff.md                           |   7 +
 PLAN.md                                            | 145 +++++++--------------
 firebase.json                                      |  12 ++
 scripts/check_i18n.js                              |  49 ++++---
 scripts/harness/baseline.json                      |   8 +-
 scripts/harness/error-leak-baseline.json           |   4 +-
 scripts/harness/error-leak-guard.mjs               |  26 ++--
 .../api/qms/instruments/calibrations/route.test.ts | 125 +++++++++++++-----
 src/app/api/qms/instruments/calibrations/route.ts  |  63 ++++++++-
 src/app/api/qms/instruments/route.test.ts          | 126 ++++++++++++++----
 src/app/api/qms/instruments/route.ts               |  39 ++++--
 src/app/api/sales/targets/route.test.ts            | 145 ++++++++++++---------
 src/app/api/sales/targets/route.ts                 |  15 ++-
 .../qms/instruments/QmsInstrumentsTab.tsx          |   5 +-
 src/components/sales/SalesTargetCard.tsx           |  26 +++-
 src/components/sales/frames/crm/CrmLeadsTab.tsx    |   9 +-
 .../marketing-consent/MarketingConsentTable.tsx    |   3 +-
 src/lib/api-auth.test.ts                           |  43 ++++++
 src/lib/api-auth.ts                                |  23 ++--
 src/lib/qms/calibrationStatus.test.ts              |   8 ++
 src/lib/qms/calibrationStatus.ts                   |   7 +-
 src/lib/security/masking.test.ts                   | 101 +++++++++++++-
 src/lib/security/masking.ts                        |  56 ++++++--
 src/locales/en.json                                |   5 +-
 src/locales/ja.json                                |   5 +-
 src/locales/ko.json                                |   5 +-
 src/locales/zh.json                                |   5 +-
 src/services/sales-snapshot.service.ts             |   8 +-
 28 files changed, 749 insertions(+), 324 deletions(-)
```

---

## 7. `npm run harness` 최종 실행 원문 출력 (포그라운드 14/14 PASS)
```text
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
[6/14] line-guard 완료 (PASS, 1.4s)
[7/14] i18n 완료 (PASS, 1.9s)
[8/14] audit 완료 (PASS, 2.8s)
[9/14] typecheck:strict 완료 (PASS, 15.6s)
[10/14] typecheck 완료 (PASS, 16.9s)
[11/14] lint 완료 (PASS, 18.5s)
[12/14] coverage 완료 (PASS, 39.6s)
[13/14] build 완료 (PASS, 40.1s)
[14/14] secret 완료 (PASS, 41.7s)

========================================
              하네스 결과 요약           
========================================
게이트                결과      소요
----------------------------------------
lint               PASS     18.5s
typecheck          PASS     16.9s
typecheck:strict   PASS     15.6s
i18n               PASS      1.9s
line-guard         PASS      1.4s
audit              PASS      2.8s
coverage           PASS     39.6s
build              PASS     40.1s
secret             PASS     41.7s
api-smoke          PASS      0.4s
rules-parity       PASS      0.2s
indexes-parity     PASS      0.2s
kst-guard          PASS      1.1s
error-leak         PASS      0.6s
----------------------------------------
14/14 통과 — PASS (총 소요시간: 41.9s)
========================================
```
(Exit Code: 0)
