# REPORT PM1: 예방보전 화면 + 서버 정정

## 1. 계획 항목(1~6) 대비 구현 표

| 번호 | 요구사항 | 구현 내용 및 반영 파일 | 상태 |
|---|---|---|---|
| 1 | 날짜 기준 KST(`toKstDateString`) | `src/app/api/production/pm/route.ts`에서 UTC `new Date().toISOString().slice(0, 10)`을 `toKstDateString()`으로 변경 | 완료 |
| 2 | GET: 보전 이력·다음 일정 둘 다 없는 설비 지어내기 제거 | `hasPm`이 false일 때 `last_maintenance_date: null`, `next_pm_date: null`, `scheduled: false`, `evaluation: null` 반환 (created_at 폴백 제거) | 완료 |
| 3 | POST: 쓰기 권한 검사 및 입력 검증 | `master`/`admin` 역할 또는 `checkWritePermission('canWriteProduction')` 검사(위반 시 403 및 쓰기 0), `equipment_id`(문자열), `performed_date`(YYYY-MM-DD·실재날짜·오늘이후불가), `interval_type`('DAYS'\|'SHOTS'), `interval_value`(양의정수, DAYS≤3650, SHOTS≤10,000,000), `cost`·`downtime_minutes`(0 이상 유한수), `description`(≤500자) 검증 (위반 시 400 및 쓰기 0) | 완료 |
| 4 | 기존 `route.test.ts` 픽스처 권한 통과 목 추가 | `route.test.ts` line 71에 `role: 'admin'` 추가 (expect 구문 무수정, 4건 전원 통과) | 완료 |
| 5 | `equipmentPm.logic.ts` 순수 함수 | `sortByUrgency` (OVERDUE → DUE_SOON → NORMAL → UNSCHEDULED), `statusLabelKey` ('OVERDUE'\|'DUE_SOON'\|'NORMAL'\|'UNSCHEDULED'), `validatePmForm` (서버 규칙 100% 동일 검증 에러코드 반환) | 완료 |
| 6 | `EquipmentPmPanel.tsx` 및 `EquipmentContent.tsx` 삽입 | GET `/api/production/pm` 테이블 렌더링, 리터럴 `t()` 상태 배지 switch, `<ModalPortal>` 모달 기반 보전 완료 기록 폼, `EquipmentContent.tsx` 패널 삽입(194줄 <= 200줄 유지) | 완료 |

---

## 2. 기존 테스트 픽스처 변경 줄

`src/app/api/production/pm/route.test.ts` (Line 71):
```diff
-      userData: { company_code: 'COMP-1' },
+      userData: { company_code: 'COMP-1', role: 'admin' },
```

---

## 3. 테스트 목록 및 통과 내역

### `src/app/api/production/pm/route.test.ts`
1. POST: OTP 등록 사용자 + claim 없음 → 401 MFA_REQUIRED 및 쓰기 0회
2. POST: OTP 등록 사용자 + claim 일치 → 200 정상 점검 기록 저장
3. GET: OTP 미등록 사용자 → 200 정상 설비 PM 현황 조회
4. POST: 구독 미보유(checkCompanyModules=false) → 403 MODULE_NOT_SUBSCRIBED 및 DB 쓰기 0회

### `src/app/api/production/pm/route.pm1.test.ts`
1. POST: 쓰기 권한 없음(canWriteProduction=false) → 403 반환 및 DB 쓰기 0회
2. POST: performed_date 검증 실패 (2026-13-01) → 400 반환
3. POST: performed_date 검증 실패 (2099-12-31, 미래) → 400 반환
4. POST: performed_date 검증 실패 (2026/09/25, 형식 오류) → 400 반환
5. POST: interval_type 유효하지 않음(WEEKS) → 400 반환
6. POST: interval_value 검증 실패 (0) → 400 반환
7. POST: interval_value 검증 실패 (1.5) → 400 반환
8. POST: interval_value 검증 실패 (3651 for DAYS) → 400 반환
9. POST: cost 음수(-1) → 400 반환
10. GET: 이력 없는 설비와 이력 있는 설비 분기 처리 검증

### `src/app/[lang]/production/equipment/components/equipmentPm.logic.test.ts`
1. statusLabelKey: scheduled가 false이거나 evaluation이 null이면 UNSCHEDULED 반환
2. statusLabelKey: evaluation.status에 따라 올바른 키 반환
3. sortByUrgency: OVERDUE -> DUE_SOON -> NORMAL -> UNSCHEDULED 순서로 정렬
4. sortByUrgency: 동일 등급 내에서는 days_remaining 오름차순 정렬
5. validatePmForm: 정상 폼이면 빈 에러 배열 반환
6. validatePmForm: equipment_id 누락 시 INVALID_EQUIPMENT_ID 반환
7. validatePmForm: performed_date 형식 및 실재 날짜 검증
8. validatePmForm: performed_date가 오늘(KST) 이후면 PERFORMED_DATE_IN_FUTURE 반환
9. validatePmForm: interval_type 유효성 검증
10. validatePmForm: interval_value 정수 및 상한값 검증
11. validatePmForm: cost 및 downtime_minutes 검증
12. validatePmForm: description 길이 검증 (500자 이하)

---

## 4. verify 실행 결과 (끝 10줄)

```text
> my-db@1.0.0 check-i18n
> node scripts/check_i18n.js

[i18n-checker] Currently registered translation keys count: 6898
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (53) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (661) within ratchet limit (697).
⚠️ [i18n-checker] WARN: Detected 5 candidate files defining constant objects with Korean values
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
Exit code: 0
