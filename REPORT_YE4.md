# REPORT_YE4 — 연말정산 서비스·API (입력·집계·확정·서류 데이터)

## 1. 작업 번호별 대비 표

| 작업 번호 | 요구 명세 | 구현 상태 | 비고 |
|---|---|---|---|
| ① inputs GET/PUT | `{year}_{uid}` 단위 공제 입력 조회 및 갱신, YE2 검증(validateDeductionInput), 확정된 정산이 이미 존재하면 409 반환, WORM 감사로그 기록 | 완료 | `src/app/api/hr/year-end/inputs/route.ts`, `saveDeductionInput` |
| ② run POST | `{year}`(2020~현재KST) 연도 유효성 검증, Payrolls 단일 필드 범위 읽기(`where month >= year-01 and <= year-12`) → `aggregate` → `journalCrosscheck` → `computeSettlement` → `{year}_{uid}` DRAFT set, CONFIRMED 문서는 덮어쓰지 않고 건너뜀+warning, 직원 단위 계산 오류(NaN) 격리, 미입력 직원 기본값+warning 'DEFAULT_INPUT', 미마감 월 warning 'UNLOCKED_MONTH', WORM 감사로그 기록 | 완료 | `src/app/api/hr/year-end/run/route.ts`, `yearEndRun.parts.ts` |
| ③ settlements GET/PATCH | GET(?year=) 목록 조회, PATCH `{uid,year,state:'CONFIRMED'}`(DRAFT→CONFIRMED만 허용, 역행 및 기확정 409, verified:false 확정 시 acknowledgeUnverified:true 필수 검증), WORM 감사로그 기록 | 완료 | `src/app/api/hr/year-end/settlements/route.ts`, `confirmSettlement` |
| ④ documents GET | GET(?year=&kind=receipt\|statement&uid=) 조회, YE3 변환(`buildReceiptData`, `buildStatementRows`) 결과 JSON 반환, 모든 쓰기 WORM 감사로그 연동, 응답 JSON 내 주민등록번호 미보관/미노출 | 완료 | `src/app/api/hr/year-end/documents/route.ts`, `getDocumentData` |

## 2. 변형 입력 테스트 이름 및 검증 내역

| # | 테스트 시나리오 | 테스트 위치 | 결과 |
|---|---|---|---|
| 1 | year 2026.5·1999·미래·문자열·미지정 400 쓰기 0회 | `inputs/route.test.ts`, `run/route.test.ts`, `settlements/route.test.ts` | PASS (400, 쓰기 0회) |
| 2 | 타 회사 uid 입력 PUT 404 쓰기 0회 | `yearEndService.test.ts`, `inputs/route.test.ts` | PASS (404, 쓰기 0회) |
| 3 | CONFIRMED 정산 재실행 시 해당 문서 set 0회 | `yearEndService.test.ts`, `run/route.test.ts` | PASS (건너뜀, set 0회) |
| 4 | 확정 후 inputs PUT 409 쓰기 0회 | `yearEndService.test.ts`, `inputs/route.test.ts` | PASS (409, 쓰기 0회) |
| 5 | acknowledgeUnverified 없이 CONFIRMED 시도 400 쓰기 0회 | `yearEndService.test.ts`, `settlements/route.test.ts` | PASS (400, 쓰기 0회) |
| 6 | run 2회 연속 같은 결과(결정적) 문서 수 불변 | `yearEndService.test.ts` | PASS (결정적 결과, 불변) |
| 7 | 직원 A 계산 오류(NaN 입력)가 직원 B 저장을 막지 않음 | `yearEndService.test.ts` | PASS (오류 격리, B 정상 저장) |
| 8 | canViewHR 단독 403 | `inputs`, `run`, `settlements`, `documents` route tests | PASS (403 거부) |
| 9 | 응답 JSON 에 주민번호 키 0개 | `settlements/route.test.ts`, `documents/route.test.ts`, `yearEndService.test.ts` | PASS (주민번호 키/값 0개) |

## 3. verify 끝 10줄

```text
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (54) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (649) within ratchet limit (697).
⚠️ [i18n-checker] WARN: Detected 5 candidate files defining constant objects with Korean values
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 4. 파일 변경 목록 (owns & parts & tests)
- `src/services/hr/yearEnd/yearEndService.ts` (122줄)
- `src/services/hr/yearEnd/yearEndService.parts.ts` (178줄)
- `src/services/hr/yearEnd/yearEndRun.parts.ts` (155줄)
- `src/services/hr/yearEnd/yearEndService.test.ts` (186줄)
- `src/app/api/hr/year-end/inputs/route.ts` (92줄)
- `src/app/api/hr/year-end/inputs/route.test.ts` (138줄)
- `src/app/api/hr/year-end/run/route.ts` (58줄)
- `src/app/api/hr/year-end/run/route.test.ts` (136줄)
- `src/app/api/hr/year-end/settlements/route.ts` (102줄)
- `src/app/api/hr/year-end/settlements/route.test.ts` (139줄)
- `src/app/api/hr/year-end/documents/route.ts` (57줄)
- `src/app/api/hr/year-end/documents/route.test.ts` (137줄)
- `REPORT_YE4.md`
