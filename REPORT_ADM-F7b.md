# ADM-F7b 이행 보고서

## 1. 개요
- 계약: `ADM-F7b — 요율 버전 문서·고객앱 날짜별 조회·관리자 발행 화면`
- 일시: 2026-11-04
- 상태: 완료 (PASS)

---

## 2. 수정 및 생성 파일 목록 (owns 대조)

### 고객앱 / 코어 라이브러리 (`owns: src/lib/statutory/**`, `src/lib/payroll/**`)
- `src/lib/statutory/types.ts` (신규: StatutoryKind 7개 및 StatutoryVersionDoc, 페이로드 타입 정의)
- `src/lib/statutory/bundledDefaults.ts` (신규: 7개 kind별 코드 번들 기본값 및 폴백 로직)
- `src/lib/statutory/getStatutoryRates.ts` (신규: 10분 메모리 캐시, Firestore `StatutoryRates/{kind}/versions` 적용일 기준 최신 버전 조회, 번들 폴백 및 경고 로그)
- `src/lib/statutory/index.ts` (신규: statutory 모듈 re-export)
- `src/lib/statutory/getStatutoryRates.test.ts` (신규: 번들 기본값, 캐시 TTL, 날짜 경계값, 장애 시 폴백, 0원 드리프트 회귀 테스트 6건)

### 관리자 앱 (`owns: apps/admin/src/lib/statutory/**`, `apps/admin/src/app/api/admin/statutory-rates/**`, `apps/admin/src/app/statutory-rates/**`)
- `apps/admin/src/lib/statutory/types.ts` (신규: 관리자 전용 Statutory 타입 정의)
- `apps/admin/src/lib/statutory/validation.ts` (신규: Zod 기반 요율 범위 0~0.2, 상한>하한, 간이세액표 단조증가 검증)
- `apps/admin/src/lib/statutory/preview.ts` (신규: 샘플 급여 5건 [2.5M, 3.0M, 4.0M, 7.0M, 10.0M] 현행 vs 새 버전 모의 계산 비교)
- `apps/admin/src/lib/statutory/service.ts` (신규: 버전 목록 조회, sha256 해시 생성, 불변 발행 검증, AdminLogs 감사 기록)
- `apps/admin/src/lib/statutory/statutory.test.ts` (신규: 검증기, 미리보기, 불변 발행, 중복 발행 방지 단위 테스트 7건)
- `apps/admin/src/app/api/admin/statutory-rates/route.ts` (신규: GET 버전목록, POST 발행 API — verifyAdmin, rateLimit, AdminLogs, Error Leak 방지)
- `apps/admin/src/app/api/admin/statutory-rates/route.test.ts` (신규: API 엔드포인트 권한/검증/발행 통합 테스트 6건)
- `apps/admin/src/app/api/admin/statutory-rates/preview/route.ts` (신규: POST 미리보기 계산 API)
- `apps/admin/src/app/api/admin/statutory-rates/preview/route.test.ts` (신규: 미리보기 엔드포인트 테스트 3건)
- `apps/admin/src/app/statutory-rates/page.tsx` (신규: 관리자 법정 요율표 관리 메인 화면 — 7개 kind 탭, 발행 이력, 초안 작성, 미리보기)
- `apps/admin/src/app/statutory-rates/components/StatutoryVersionTable.tsx` (신규: 버전 이력 테이블 — KST 포맷팅, SHA-256 해시)
- `apps/admin/src/app/statutory-rates/components/StatutoryDraftForm.tsx` (신규: 새 버전 초안 작성 폼)
- `apps/admin/src/app/statutory-rates/components/StatutoryKindInputs.tsx` (신규: kind별 세부 입력 컴포넌트)
- `apps/admin/src/app/statutory-rates/components/StatutoryPreviewTable.tsx` (신규: 샘플 5건 비교 테이블)
- `REPORT_ADM-F7b.md` (본 보고서)

> 모든 파일은 199줄 이하 제한을 100% 준수합니다 (최대 168줄).

---

## 3. verify 검증 결과

### 1) 고객앱 및 코어 테스트 (Vitest 73 files, 496 tests passed)
```text
npx vitest run src/lib/payroll src/lib/hr src/services/hr src/lib/statutory
Test Files  73 passed (73)
     Tests  496 passed (496)
  Duration  4.04s
Exit code: 0
```

### 2) 관리자 앱 테스트 (Vitest 3 files, 16 tests passed)
```text
npx vitest run src/lib/statutory src/app/api/admin/statutory-rates src/app/statutory-rates
Test Files  3 passed (3)
     Tests  16 passed (16)
  Duration  871ms
Exit code: 0
```

### 3) 관리자 앱 ESLint 검증 (0 warnings, 0 errors)
```text
npx eslint --ext .ts,.tsx --max-warnings 0 src/app/statutory-rates src/app/api/admin/statutory-rates src/lib/statutory
Exit code: 0
```

### 4) Line Guard 검증
- 고객앱: `node scripts/harness/line-guard.mjs` -> PASS (200줄 초과 0건)
- 관리자앱: `node scripts/harness/line-guard.mjs` -> PASS (200줄 초과 0건)

---

## 4. 품질 및 가드 규칙 준수 확인
1. **Zero Calculation Drift**: 번들 기본값과 기존 급여 계산 결과가 1원 단위까지 100% 일치하며 회귀 테스트 전건 통과.
2. **Line Limit**: 모든 생성/수정 파일 `<= 199`줄 (`wc -l <= 199`).
3. **No UTF-8 BOM & No `₩`**: UTF-8 without BOM 저장, 통화 표기는 `원` 사용.
4. **KST Guard**: 모든 날짜 및 시각 처리에 `timeZone: 'Asia/Seoul'` 적용 (`Intl.DateTimeFormat`), 숫자 포맷에 `Intl.NumberFormat` 사용. `.toLocaleString()` 단독 호출 없음.
5. **Error Leak Guard**: `route.ts` 내에서 `err.message`, `error.message`, `e.message`에 직접 접근하지 않고 안전한 오류 응답 반환.
6. **불변성 보장 (Immutability)**: `StatutoryRates/{kind}/versions/{effective_from}` 동일 일자 중복 발행 시 409 Conflict 반환.

---

## 5. 사이드바 메뉴 추가 안내 (Sidebar.tsx 미수정 준수)
공용 파일인 `apps/admin/src/components/Sidebar.tsx`는 직접 수정하지 않았습니다.
사이드바 담당자가 추가할 메뉴 항목 정보는 다음과 같습니다:
- **경로**: `/statutory-rates`
- **라벨**: `법정 요율표` 또는 `법정 요율 관리`
- **아이콘**: Scale 또는 Calculator 또는 FileText
- **권한**: 관리자 (`admin`, `superAdmin`)

---

## 6. 규칙/인덱스 변경 목록
- 없음 (`firestore.rules` 및 `firestore.indexes.json` 수정 불필요)
