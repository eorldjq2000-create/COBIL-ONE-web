# REPORT — PX-6: 설정 › 연동 "택배 계약" 카드 + 연동 현황 서버 계산

## 1. 개요 및 작업 요약
- **목적**: 설정 › 연동 탭에 택배 계약 카드(목록·추가·수정·해지·다시 켜기·승인 상태 확인) 신규 구현, 연동 현황 API 권한 판정 결함 수정(`isAuditManager` 적용) 및 조회 업체/승인 계약 수 서버 계산 로직 추가.
- **결과**: `verify` 게이트 11종 전체 통과 (Exit Code: 0).

---

## 2. 수정 및 생성 파일 목록 (owns 대조)

| 파일 경로 | 작업 구분 | 줄 수 | 설명 |
|---|---|---|---|
| `src/lib/integrations/parcelStatusInput.ts` | 신규 생성 | 45줄 | `resolveTrackingProvider`, `isApprovedActiveContract`, `countApprovedContracts` 순수 로직 |
| `src/lib/integrations/parcelStatusInput.test.ts` | 신규 생성 | 116줄 | 어댑터 판정 매핑 및 `selectAdapter` 일치 검증 테스트 |
| `src/lib/integrations/integrationStatus.ts` | 수정 | 159줄 | `IntegrationRow` / `BuildIntegrationRowsInput` 에 `parcel` 선택 필드 추가 |
| `src/app/api/settings/integrations/route.ts` | 수정 | 142줄 | 권한 결함 정정(`isAuditManager`), 계약 문서 5건 getDoc 조회 및 `parcel` 계산, 존재 확인 분기 제거 |
| `src/app/api/settings/integrations/route.parcel.test.ts` | 신규 생성 | 179줄 | API 권한 4행, 계약 5건 집계, 조회 업체 판정 4행 모의 테스트 |
| `src/components/settings/parcel/carrierContract.logic.ts` | 신규 생성 | 200줄 | 택배 계약 UI 순수 비즈니스 로직, Zod 클라이언트 사전 검증, KST 포맷팅 |
| `src/components/settings/parcel/carrierContract.logic.test.ts` | 신규 생성 | 197줄 | 로직 검증 및 4개 로케일 키 전수 검사 (77개 키) |
| `src/components/settings/parcel/useCarrierContracts.ts` | 신규 생성 | 191줄 | 택배 계약 CRUD API 통신 커스텀 훅 (동시 1건 제어, 멱등키 발급) |
| `src/components/settings/parcel/CarrierContractTable.tsx` | 신규 생성 | 158줄 | PC 테이블 뷰 및 375px 모바일 카드 뷰 (표시 전용 컴포넌트) |
| `src/components/settings/parcel/carrierContractTable.test.ts` | 신규 생성 | 106줄 | 테이블 렌더링 및 권한/상태별 버튼 마크업 단언 테스트 |
| `src/components/settings/parcel/CarrierContractForm.tsx` | 신규 생성 | 184줄 | ModalPortal 기반 계약 추가/수정 모달 폼 (Zod 사전 검증 연동) |
| `src/components/settings/parcel/CarrierContractCard.tsx` | 신규 생성 | 173줄 | 연동 설정 내 택배 계약 카드 컨테이너 (인라인 해지 확인 모달) |
| `src/components/settings/tabs/IntegrationCenterCard.tsx` | 수정 | 168줄 | 로딩 완료 시 `<CarrierContractCard>` 렌더링 연결 |
| `src/locales/ko.json` | 수정 (추가) | - | 신규 한국어 번역 키 등록 (CRLF 유지, BOM 없음) |
| `src/locales/en.json` | 수정 (추가) | - | 신규 영어 번역 키 등록 (CRLF 유지, BOM 없음) |
| `src/locales/ja.json` | 수정 (추가) | - | 신규 일본어 번역 키 등록 (CRLF 유지, BOM 없음) |
| `src/locales/zh.json` | 수정 (추가) | - | 신규 중국어 번역 키 등록 (CRLF 유지, BOM 없음) |
| `REPORT_PX-6.md` | 신규 생성 | - | 완료 보고서 |

- 모든 신규/수정 파일은 200줄 상한선(line-guard)을 철저히 준수함.

---

## 3. 세부 항목별 결과

### 3-1. `route.ts` 줄 수 전후 비교
- **수정 전**: 137줄
- **수정 후**: 142줄 (순증 5줄, 200줄 제한 내 여유 유지)

### 3-2. `selectAdapter` 일치 시험 결과
- `src/lib/integrations/parcelStatusInput.test.ts`:
  - `resolveTrackingProvider`의 판정 결과가 `waybill/adapter.ts`의 `selectAdapter`와 100% 동일함을 단언하는 테스트 작성 및 통과.
  - 테스트 케이스: `tracking_enabled: false`, `tracking_provider: 'sweettracker'` (키 유/무), 택배 API 키 유/무, 미지원 프로바이더 등 총 4개 테스트 케이스 전원 패스.

### 3-3. 권한 결함 수정 검증
- 기존 최상위 `userData.canManageSettings === true`를 참조하던 결함을 `isAuditManager(userData)`(`master`, `admin`, 또는 `custom_permissions.canManageSettings === true`)로 교체.
- `route.parcel.test.ts`에서 `staff + 최상위 canManageSettings` 시 Firestore 읽기 0회 및 403 반환 검증 완료.

### 3-4. 보안 및 안티그래비티 규율
- `console.log`, `localStorage`, `sessionStorage` 사용 건수: 0건.
- `userData.canManageSettings` 잔존 건수: 0건.
- 기존 단위 테스트의 `expect` 제거 diff: 0건.
- 4개 국어 번역 파일 BOM(0xEF) 검출: 0건.

### 3-5. attempt 2 (PX-6-2): 계약 및 문서 읽기 존재 확인 분기 제거
- `src/app/api/settings/integrations/route.ts` 내 계약 문서 및 회사/웹훅 문서 읽기에서 `typeof s.data === 'function'` 패턴을 제거하고 `s.exists ? s.data() : null`로 통일.
- `test "$(grep -c "typeof s.data === 'function'" src/app/api/settings/integrations/route.ts)" = 0` 통과 확인.

---

## 4. `verify` 명령 실행 결과 (종료 직전 10줄)

```text
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Modal Portal] PASS: 975 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)

> my-db@1.0.0 check-i18n
> node scripts/check_i18n.js

[i18n-checker] Currently registered translation keys count: 8214
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (103) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (658) within ratchet limit (697).
⚠️ [i18n-checker] WARN: Detected 5 candidate files defining constant objects with Korean values:
  - src/components/common/BusinessCheckInput.tsx
  - src/components/common/MesWeatherWidget.tsx
  - src/components/common/OcrDocumentScannerModal.tsx
  - src/components/finance/CreditRiskAlarmBanner.tsx
  - src/PolicyModal.tsx
✅ [i18n-checker] All i18n checks passed cleanly!
VERIFY EXIT 0
```
- Exit Code: 0 (전체 통과)

---

## 5. 미수행 및 특이사항
- 처리하지 못한 항목: 없음 (계획서 요구사항 100% 완료).
- 범위 밖이라 수정하지 않은 사항: 우편번호 검색 팝업(코드베이스 외부 스크립트 미도입으로 5자리 직접 입력 적용), 송장 창 발행 탭(PX-7) 및 사용량 카드(PX-8).
