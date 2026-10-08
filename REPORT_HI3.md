# REPORT — HI3 보험 서비스·API (상태/이벤트/장부/reconcile/프로필)

## 1. 작업 번호별 구현 대비표

| # | 항목 | 구현 내용 | 상태 |
|---|---|---|---|
| ① | status GET/PUT | - GET: 회사 소속 `InsuranceStatuses` 목록 반환<br>- PUT: `canWriteFiling` 검증, 자기 회사 소속 직원 확인(타사 404), `docBranchUid` 적용, `set merge`, WORM `InsuranceStatuses` 감사 로그 기록 | 완료 |
| ② | events GET/POST/PATCH | - GET: `?state=` 쿼리 파라미터 필터링 지원<br>- POST: 수동 이벤트 등록, 멱등 ID(`{type}_{uid}_{date}`) 기반 `create` 호출, 이미 존재 시 200 duplicated 반환<br>- PATCH: filing_state DRAFT → EXPORTED → FILED 전진만 허용, 후진 시 409 반환 및 쓰기 0회 | 완료 |
| ③ | ledger GET/POST | - POST: `canViewPayrollDerived + canWriteFiling` 동시 검증, 해당 월 Payrolls 1000건 조회, HI1 로직 변환 후 `{month}_{uid}` 저장, 1000건 이상 시 `truncated: true` 플래그, `PayrollLocks` 월 마감 여부 응답 포함<br>- GET: `?month=` 파라미터 검증 및 월별 장부 목록/마감여부 조회 | 완료 |
| ④ | reconcile POST | - 소속/승인/비제외 직원 중 `InsuranceStatuses` 부재 시 `ACQUIRE` 초안 자동 생성<br>- ACTIVE 상태이나 소속 직원 목록에 없는 경우 `LOSE` 초안 생성(오늘 KST)<br>- 결과 건수만 로그 출력(PII 노출 차단)<br>- 연속 2회 호출 시 2회차 생성 0건 멱등성 보장 | 완료 |
| ⑤ | profile GET/PUT | - 회사 설정 `HrFilingProfile/main` 조회 및 수정<br>- 주민번호 형태(13자리 숫자) 입력 시 400 차단 및 오류 노출 방지 | 완료 |

---

## 2. 변형 입력 테스트 목록 (24/24 통과)

1. `무인증 요청 시 401 반환 및 쓰기 0회` (status, events, ledger, reconcile, profile)
2. `canViewHR 단독 권한자 접근 시 403 및 쓰기 mock 0회` (status, events, ledger, reconcile, profile)
3. `타 회사 uid 수정/이벤트 생성 요청 시 404 반환 및 쓰기 mock 0회` (status, events)
4. `month 2026-13, abc, 미지정 400 반환 및 쓰기 0회` (ledger)
5. `이벤트 POST 두 번째 호출 duplicated 200, create 1회만` (events)
6. `filing_state 후진(FILED→DRAFT) 409 및 쓰기 0회` (events)
7. `filing_state 전진(DRAFT→EXPORTED) 200 및 exported_at 기록` (events)
8. `profile에 13자리 숫자 필드 포함 시 400 반환 및 쓰기 0회` (profile)
9. `ledger에 알바/외부 급여 문서 섞임 → 해당 행 미생성` (ledger)
10. `limit 1000 초과/도달 시 truncated 경고 및 locked 상태 응답 포함` (ledger)
11. `reconcile 두 번 연속 호출 시 2회차 생성 0건` (reconcile)
12. `주민등록번호 13자리 형태 차단 및 YYYY-MM 형식 검증 단위 테스트` (insuranceValidation)

---

## 3. 신규 Parts 파일 목록

1. `src/services/hr/insurance/insuranceService.parts.ts`: 프로필 관리 및 이벤트 상태 전진 헬퍼 (73줄)
2. `src/services/hr/insurance/insuranceValidation.ts`: 주민등록번호 정규식 탐지 및 월 형식 검증 (34줄)
3. `src/app/api/hr/insurance/insuranceGuard.ts`: 공통 토큰 검증, 회사코드, HR 모듈 체크, 권한 가드 (48줄)

---

## 4. Verify 실행 결과 (Exit Code: 0)

### 실행 명령
```bash
node scripts/harness/view-inline-guard.mjs && node scripts/harness/kst-guard.mjs && node scripts/harness/error-leak-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/services/hr/insurance/insuranceService.ts src/services/hr/insurance/ledgerService.ts src/services/hr/insurance/reconcileService.ts && npx vitest run src/app/api/hr/insurance src/services/hr/insurance && npm run check-i18n && node scripts/harness/line-guard.mjs
```

### verify 출력 끝 10줄
```text
> my-db@1.0.0 check-i18n
> node scripts/check_i18n.js

[i18n-checker] Currently registered translation keys count: 7114
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (53) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (661) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
