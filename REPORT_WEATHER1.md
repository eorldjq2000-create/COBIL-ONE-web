# REPORT: WEATHER1 — 날씨 위치 추적 제거 및 사용자 지역 직접 선택

## 1. 작업 개요 및 의사결정 요약
- **결정 (Decision)**: 브라우저 현재 위치 추적(navigator.geolocation) 및 서버 외부 주소 변환(OpenStreetMap Nominatim)을 완전히 제거하고, 17개 시·도 지역 직접 선택(`region` 파라미터) 시스템으로 전환. 브라우저 Permissions-Policy에서 `geolocation=()`로 위치 API 전면 차단. 출퇴근 UI 문구에서 "GPS"를 제거하고 실제 동작에 일치시킴.
- **이유 (Reason)**: 개인위치정보 수집 및 제3자(외부 해외 서버) 전송 관련 국내 위치정보법 이슈 선제적 해소.
- **제약 (Constraint)**: 17개 시·도 좌표 표준 유지, API 역지오코딩 외부 호출 0건, 인라인 스타일 금지, 200줄 래칫 준수, 다국어(ko/en/ja/zh) 4개 로케일 동기화.
- **다음 확인 (Next Action)**: 대시보드 지역 선택 및 출퇴근 모달 UI 렌더링 검증 완료.

## 2. 수정한 파일 목록 (owns 대조)
- `src/lib/weather/regions.ts` (신규): 17개 시·도 좌표 목록, DEFAULT_WEATHER_REGION, findWeatherRegion, findRegionByName
- `src/lib/weather/regions.test.ts` (신규): 17개 지역 무중복 및 탐색 단위 테스트
- `src/app/api/finance/weather/route.ts`: ?region=<code> 파라미터 기반 처리, lat/lon 무시, reverseGeocodeKo 제거, location=지역명 반환
- `src/app/api/finance/weather/route.region.test.ts` (신규): 부산 격자 좌표 매핑, seoul 폴백, nominatim 호출 0회 검증
- `src/hooks/mydb-dashboard/useDashboardWeather.ts`: navigator.geolocation 완전 제거, cobil_weather_region / cobil_last_weather:<code> 캐시, region/setRegion 노출
- `src/app/[lang]/dashboard/components/DashboardContent.tsx`: DashboardHeader에 region/setRegion 전달
- `src/components/dashboard/DashboardHeader.tsx`: 날씨 문구 옆 17개 지역 선택 select 드롭다운 추가 (aria-label t('날씨 지역'))
- `src/hooks/ai-context/fetchExternalContext.ts`: LOCATION_COORDS 제거 후 findRegionByName 기반 ?region=<code> 호출 연동
- `src/lib/security/permissionsPolicy.ts`: geolocation=() 차단 적용
- `src/lib/security/permissionsPolicy.test.ts`: geolocation=() 단언 1개 갱신
- `src/components/mobile/modals/MobileClockInModal.tsx`: 출퇴근 모달 GPS 관련 문구 수정
- `src/locales/ko.json`: 신규 번역 키 5개 등록
- `src/locales/en.json`: 신규 번역 키 5개 등록
- `src/locales/ja.json`: 신규 번역 키 5개 등록
- `src/locales/zh.json`: 신규 번역 키 5개 등록
- `REPORT_WEATHER1.md`: 본 보고서

*owns 밖 수정: 0건 (엄격 준수)*

## 3. 완료 조건 grep 2개 결과

### 1) geolocation / getCurrentPosition / watchPosition 탐색
명령: `git grep -n "geolocation\|getCurrentPosition\|watchPosition" -- src ':!*.test.ts'`
```
src/lib/security/permissionsPolicy.ts:2:  'camera=(self), geolocation=(), microphone=(self), payment=(self), usb=(), bluetooth=(), serial=(), hid=(), magnetometer=(), gyroscope=(), accelerometer=()';
```
-> permissionsPolicy.ts의 `geolocation=()` 단 한 줄만 존재 (PASS)

### 2) reverseGeocodeKo 호출 탐색
명령: `git grep -n "reverseGeocodeKo" -- src ':!*.test.ts' ':!src/lib/geo/*'`
```
(출력 없음, exit code 1)
```
-> 0건 매칭 (PASS)

## 4. verify 실행 결과 (exit code: 0)

```
PASS view-inline guard: 0 violations found
[Modal Portal] PASS: 916 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
[kst-guard] 실측치: A(toLocale)=85, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS (개선 감지): 기준선을 다음으로 낮출 수 있습니다 -> A: 85 (기준선 86)
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-weather1

 Test Files  44 passed (44)
      Tests  259 passed (259)
   Start at  04:02:07
   Duration  5.79s (transform 9.88s, setup 0ms, import 31.69s, tests 2.54s, environment 8ms)

> my-db@1.0.0 check-i18n
> node scripts/check_i18n.js

[i18n-checker] Currently registered translation keys count: 7579
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (56) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (650) within ratchet limit (697).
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
