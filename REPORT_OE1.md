# OE1 완료 보고서

## 1. 구현 대비표 (PLAN 1~7)

| 번호 | 요구 항목 | 구현 위치 | 상태 | 설명 |
|:---:|:---|:---|:---:|:---|
| 1 | `validateOeeRecord` | `src/lib/production/oeeRecords.ts` | 완료 | 장비ID 유효성, KST 날짜/실재/미래여부, 계획시간(1~1440), 비가동(0~계획), 택트타임(0~86400), 생산수량/양품수량 정밀 검증 및 에러코드 반환 |
| 2 | `sumMicroStopMinutes` | `src/lib/production/oeeRecords.ts` | 완료 | 해당 설비 및 KST 일자의 loss_seconds 합 ÷ 60 반올림 (UTC 15:00 이후 KST 익일 반영) |
| 3 | `averageOee` | `src/lib/production/oeeRecords.ts` | 완료 | 최근 기록 대상 평균 OEE% 산출(소수점 1자리), ISO 엔진과 일치하는 등급 산정, 0건 시 null 반환 |
| 4 | GET `/api/production/oee/records` | `src/app/api/production/oee/records/route.ts` | 완료 | `days`(1~90, 기본 7, 0/91 차단) 단일필드 쿼리 + average 반환, `prefill=1` 요청 시 비가동 및 이전 사이클타임/계획시간 제공 |
| 5 | POST `/api/production/oee/records` | `src/app/api/production/oee/records/route.ts` | 완료 | MES 쓰기 권한 검증(미인증 401, 미권한 403 set 0), payload 검증(400 set 0), 설비 존재 검증(404 set 0), `{equipment_id}_{date}` 단일 문서 덮어쓰기 정정 저장 |
| 6 | `OeeRecordPanel.tsx` UI | `src/app/[lang]/production/equipment/components/OeeRecordPanel.tsx` | 완료 | 설비/일자 선택 시 prefill 호출, 비가동/택트타임/계획시간 자동 채움, 저장 후 OEE 결과 표시, 최근 7일 내역 테이블 렌더링, 193줄 유지 |
| - | `EquipmentContent.tsx` 삽입 | `src/app/[lang]/production/equipment/components/EquipmentContent.tsx` | 완료 | `EquipmentPmPanel` 바로 아래에 `OeeRecordPanel` 1줄 삽입, 195줄 유지 |
| 7 | `useCustomDashboardData.ts` 연동 | `src/components/dashboard/custom/useCustomDashboardData.ts` | 완료 | 요약 조회 흐름 7단계로 `GET /api/production/oee/records?days=7` 호출, average 시 `setOeeSummary`, 미존재 시 null 유지, 196줄 유지 |

---

## 2. 테스트 항목

### `src/lib/production/oeeRecords.test.ts` (11건)
- `validates a completely valid record without errors`
- `detects invalid equipment_id`
- `detects invalid date format and non-existent dates`
- `detects date in future relative to todayKst`
- `detects invalid planned_minutes`
- `detects invalid downtime_minutes`
- `detects invalid ideal_cycle_seconds`
- `detects invalid total_pieces`
- `detects invalid good_pieces`
- `sums micro-stop minutes for target equipment and date with KST boundary logic`
- `calculates average OEE and handles empty records`

### `src/app/api/production/oee/records/route.test.ts` (6건)
- `returns 403 and performs 0 writes when user lacks production write permission`
- `returns 400 and performs 0 writes when payload validation fails`
- `returns 404 when equipment does not exist`
- `saves record with doc ID {equipment_id}_{date} and calculated oeePercent on success`
- `returns 400 when GET days is 0 or 91`
- `returns prefill response keys: downtime_minutes, ideal_cycle_seconds, planned_minutes`

---

## 3. verify 실행 결과 (끝 10줄)

```text
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (53) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (661) within ratchet limit (697).
⚠️ [i18n-checker] WARN: Detected 5 candidate files defining constant objects with Korean values:
  - src/components/common/BusinessCheckInput.tsx
  - src/components/common/MesWeatherWidget.tsx
  - src/components/common/OcrDocumentScannerModal.tsx
  - src/components/finance/CreditRiskAlarmBanner.tsx
  - src/components/PolicyModal.tsx
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
