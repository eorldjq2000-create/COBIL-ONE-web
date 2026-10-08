# REPORT — FA4 고정자산 대장 화면

## 1. 작업 번호별 대비 표

| # | 계획 항목 | 구현 내용 | 결과 |
|---|---|---|---|
| 1 | `fixedAssetRegister.logic.ts` 순수 로직 구현 | `summarize(assets)`(원가·누계·장부가 합), `filterAssets(assets, { status, q })`, `validateForm(form)`(FA1 스키마 재사용), `nextRunMonth(assets, nowYm)`, `canDispose(asset)` 구현 | 완료 |
| 2 | `page.tsx` 라우트 페이지 | `SubscriptionGuard moduleId="finance"` 감싸고 `FixedAssetsContent` 마운트 | 완료 |
| 3 | `FixedAssetsContent.tsx` 메인 화면 | 상단 요약 카드(원가/누계/장부가/자산수), 검색·상태필터, 자산 목록 테이블, 권한(`canWriteFinance`)에 따른 등록·상각·처분 제어 | 완료 |
| 4 | `useFixedAssets.ts` 데이터 훅 | API 연동(`/api/finance/fixed-assets`), 등록 시 `crypto.randomUUID()` 멱등키 전송, 처분 연동, `runDepreciation` remaining>0 반복 호출 및 진행률/건너뜀 추적, submitting 연타 차단 | 완료 |
| 5 | `FixedAssetFormModal.tsx` 자산 등록 모달 | `ModalPortal` 사용, 10개 필드 입력 및 `validateForm` 유효성 검증, 제출 중 버튼 잠금 | 완료 |
| 6 | `DepreciationRunPanel.tsx` 월 상각 실행 패널 | `ModalPortal` 사용, 대상월 선택(`nextRunMonth` 추천), 반복 실행 진행상황 표시 및 건너뛴 자산(MONTH_LOCKED 등) 사유 목록 출력 | 완료 |
| 7 | `DisposeModal.tsx` 자산 처분 모달 | `ModalPortal` 사용, 장부가액 표시, 처분일자·대금·사유 입력 및 제출 중 잠금 | 완료 |
| 8 | 다국어(i18n) 및 로케일 사전 키 | 4개 언어(ko, en, ja, zh)에 54개 신규 키 추가(ko는 값=키, 키 추가만 수행 및 정렬/기존값 불변 유지) | 완료 |
| 9 | 200줄 원칙 준수 | 8개 신규 파일 모두 200줄 이내(28개 기준선 유지) | 완료 |

## 2. 변형 입력 테스트 목록 (`fixedAssetRegister.logic.test.ts`)

- `summarize`:
  - `빈 목록 요약 시 모든 합계가 0이어야 한다` (빈 목록 0)
  - `전부 처분 상태 자산만 있을 때 올바르게 집계해야 한다` (전부 처분)
- `filterAssets`:
  - `필터 대소문자 및 공백 질의를 올바르게 처리해야 한다` (대소문자/공백/키워드)
  - `상태별 필터링을 올바르게 처리해야 한다` (ACTIVE / ALL)
- `validateForm`:
  - `비용 0, 음수, 문자열, 소수 입력을 거부해야 한다`
  - `잔존가액이 취득원가 이상인 경우를 거부해야 한다`
  - `정률법 기초누계액 자산이 중간 시작월을 가질 때 거부해야 한다`
  - `유효하지 않은 날짜 2026-02-30 입력을 거부해야 한다`
  - `올바른 폼 데이터는 성공해야 한다`
- `nextRunMonth`:
  - `미상각 자산은 취득월 또는 상각시작월을 다음 상각월로 반환해야 한다` (미상각)
  - `최근 상각 자산은 마지막 상각월의 다음 달을 반환해야 한다` (최근 상각)
  - `다음 상각월이 기준월(nowYm)보다 미래인 경우 null을 반환해야 한다` (미래)
- `canDispose`:
  - `상태별로 처분 가능 여부를 올바르게 반환해야 한다` (ACTIVE: true, FULLY_DEPRECIATED: true, DISPOSED: false, is_deleted: false, null/undefined: false)

## 3. 수정한 파일 목록 (`owns` 대조)

- `src/app/[lang]/finance/fixed-assets/page.tsx` (신규, owns 일치)
- `src/app/[lang]/finance/fixed-assets/components/FixedAssetsContent.tsx` (신규, owns 일치)
- `src/app/[lang]/finance/fixed-assets/components/FixedAssetFormModal.tsx` (신규, owns 일치)
- `src/app/[lang]/finance/fixed-assets/components/DepreciationRunPanel.tsx` (신규, owns 일치)
- `src/app/[lang]/finance/fixed-assets/components/DisposeModal.tsx` (신규, owns 일치)
- `src/app/[lang]/finance/fixed-assets/components/useFixedAssets.ts` (신규, owns 일치)
- `src/app/[lang]/finance/fixed-assets/components/fixedAssetRegister.logic.ts` (신규, owns 일치)
- `src/app/[lang]/finance/fixed-assets/components/fixedAssetRegister.logic.test.ts` (신규, owns 일치)
- `src/locales/ko.json` (수정, owns 일치)
- `src/locales/en.json` (수정, owns 일치)
- `src/locales/ja.json` (수정, owns 일치)
- `src/locales/zh.json` (수정, owns 일치)
- `REPORT_FA4.md` (신규, owns 일치)

*owns 외 파일 변경 없음 (`owns` 위반 0건).*

## 4. `verify` 실제 실행 결과 (exit code: 0)

```
이관 계약 검증
------------------------------
D. 계약 필드          PASS
A. 범위 준수(owns)   PASS
B. 검증 명령(verify) PASS
C. 미해결(open)      경고 없음
------------------------------
결과: PASS
```

### verify 끝 10줄:
```
  Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (54) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (661) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 5. 미처리 항목 및 발견 사항

- 미처리 항목: 없음 (전체 계획 및 변형 입력 테스트 완수)
- 범위 밖이라 안 고친 사항: 없음
