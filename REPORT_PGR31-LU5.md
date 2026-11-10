# REPORT: PGR31-LU5 (묶음 5: L-U5 바코드 검수 모달 및 거래명세서 출력 v2 정비)

- **작업 일시**: 2026-11-10
- **담당 번들**: W4 화면 연결 — `L-U5`
- **위험도**: medium
- **목적**: `DocumentCompanyHeader`의 v1 API 호출(`/api/companies/profile`)을 제거하고 `GET /api/v2/me` 프로필 바인딩으로 전환하며, `DeliveryNoteModal` 거래명세서 출력 시 공급자/공급받는자 사업자등록번호 및 납품일자 KST 정합 완료.

---

## 1. 소유 파일 (`owns`) 대조 및 줄 수 검증 (200줄 래칫)

| 소유 파일 (`owns`) | 변경 여부 | 줄 수 (`wc -l`) | 200줄 기준 준수 |
|---|---|---|---|
| `src/app/[lang]/orders/shipments/components/ShipmentScanInspectModal.tsx` | 확인 (서버 미비 보고) | 189줄 | PASS (199줄 이하) |
| `src/app/[lang]/orders/shipments/components/DeliveryNoteModal.tsx` | 수정 | 186줄 | PASS (199줄 이하) |
| `src/components/documents/DocumentCompanyHeader.tsx` | 수정 | 176줄 | PASS (199줄 이하) |
| `src/app/[lang]/orders/shipments/components/shipmentScan.logic.test.ts` | 수정 (테스트 추가) | 182줄 | PASS (199줄 이하) |
| `REPORT_PGR31-LU5.md` | 생성 | 본 문서 | PASS |

`git status` 기준 owns 밖 파일 수정 0건 (계약 완전 준수).

---

## 2. 사전 실패 시험 확인 (1단계 실패 원문)

`shipmentScan.logic.test.ts`에 실패하는 시험 후보를 먼저 작성한 후 vitest 실행:

### 실패 시험 실행 로그 원문
```text
 RUN  v4.1.12 A:/lanes/pgr31-lu5

 ❯ src/app/[lang]/orders/shipments/components/shipmentScan.logic.test.ts (17 tests | 1 failed) 18ms
       × DeliveryNoteModal 열람 시 옛 /api/companies/profile 호출이 차단되고 v2 프로필 정보가 바인딩된다 8ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/app/[lang]/orders/shipments/components/shipmentScan.logic.test.ts > shipmentScan.logic > DeliveryNoteModal v2 profile & KST date alignment > DeliveryNoteModal 열람 시 옛 /api/companies/profile 호출이 차단되고 v2 프로필 정보가 바인딩된다
AssertionError: expected "vi.fn()" to not be called with arguments: [ '/api/companies/profile' ]

Received:

  1st vi.fn() call:

Compared values have no visual difference.


Number of calls: 1 

 ❯ src/app/[lang]/orders/shipments/components/shipmentScan.logic.test.ts:159:31
    157|       try {
    158|         const res = await fetchDocumentProfileCached();
    159|         expect(fetchMock).not.toHaveBeenCalledWith('/api/companies/pro…
       |                               ^
    160|         expect(fetchMock).toHaveBeenCalledWith('/api/v2/me');
    161|         expect(res?.company_name).toBe('주식회사 코빌');

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed | 16 passed (17)
   Start at  11:07:39
   Duration  1.66s (transform 418ms, setup 0ms, import 898ms, tests 18ms, environment 0ms)
```

---

## 3. 구현 및 전환 상세 내역 (2단계)

### 3-1. `src/components/documents/DocumentCompanyHeader.tsx`
- 옛 v1 엔드포인트 `fetch("/api/companies/profile")` 호출 제거.
- `fetch("/api/v2/me")`를 호출하여 v2 `MeProfile`(`profile.company`, `profile.settings`) 응답을 파싱 및 캐싱하도록 전환.
  - `company_name`: `comp?.name || data?.company_name || ""`
  - `biz_no`: `comp?.biz_no || comp?.code || data?.biz_no`
  - `ceo_name`, `address`, `phone`, `email` 등 공급자 정보 호환 파싱.
  - `logo_data_url`: `settings?.company_logo`
  - `seal_data_url`: `settings?.stamp_url`
- 테스트 격리를 위한 `resetDocumentProfileCacheForTest()` 유틸 함수 추가.

### 3-2. `src/app/[lang]/orders/shipments/components/DeliveryNoteModal.tsx`
- **공급받는자(고객) 사업자등록번호 정합**:
  - `resolveClientBizNo(deliveryNoteShipment)` 헬퍼 구현 및 export.
  - 고객 사업자번호가 존재할 경우 `{t('사업자번호')}: {formatBizNo(clientBizNo)}`로 안전하게 바인딩.
- **납품일자 KST 정합**:
  - `parseDeliveryDateKst(shippedAt)` 헬퍼 구현 및 export.
  - Firestore 타임스탬프(`seconds`), ISO 문자열, Date 객체 등을 모두 `toKstDateString`을 통해 한국 표준시(`YYYY-MM-DD`)로 정합 변환.
  - PDF 출력 파일명 및 화면 렌더링에 KST 날짜 일관 적용.
- **다국어(i18n) 자동 적용 규격 준수**:
  - 미적용 한국어 텍스트(`거래명세표 (A4) 출력 미리보기`, `거 래 명 세 표 (공급받는자 보관용)`, `출력하기 (Print)`, `합 계 금 액` 등)에 `t(...)` 적용.

### 3-3. `src/app/[lang]/orders/shipments/components/shipmentScan.logic.test.ts`
- v2 프로필 호출 및 옛 API 차단 단언 검증:
  - `expect(fetchMock).not.toHaveBeenCalledWith('/api/companies/profile')`
  - `expect(fetchMock).toHaveBeenCalledWith('/api/v2/me')`
  - 공급자 프로필 정보 바인딩 확인 (`company_name`, `biz_no`).
- KST 납품일자 및 고객 사업자등록번호 파싱 정합성 테스트 추가.

---

## 4. 서버 미비 및 미전환 항목 보고

- **컴포넌트**: `src/app/[lang]/orders/shipments/components/ShipmentScanInspectModal.tsx:52`
- **의존 훅**: `src/hooks/scan/useUnifiedScan.ts`
- **사유**: 바코드 스캔 해석 라우트 `POST /api/inventory/scan-resolve`가 아직 v2에 없음 (`/api/v2/inventory/scan-resolve` 신설 필요).
- **조치**: `owns` 목록 밖 파일이므로 훅 및 서버 라우트를 임의 수정하지 않고 현행 유지 후 본 리포트에 명시.

---

## 5. 최종 검증 결과 (Verify)

### 5-1. 단위 테스트 (`npx vitest run src/app/[lang]/orders/shipments/components/shipmentScan.logic.test.ts`)
```text
 RUN  v4.1.12 A:/lanes/pgr31-lu5

 Test Files  1 passed (1)
      Tests  18 passed (18)
   Start at  11:10:34
   Duration  1.05s (transform 416ms, setup 0ms, import 819ms, tests 11ms, environment 0ms)
```
- **Exit Code**: 0 (18개 테스트 전체 통과)

### 5-2. TypeScript 타입 검사 (`npx tsc --noEmit`)
- **Exit Code**: 0 (컴파일/타입 에러 0건)

### 5-3. 모달 포털 가드 (`node scripts/harness/modal-portal-guard.mjs`)
```text
[Modal Portal] PASS: 1369 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
```
- **Exit Code**: 0

### 5-4. 인라인 뷰 가드 (`node scripts/harness/view-inline-guard.mjs`)
```text
PASS view-inline guard: 0 violations found
```
- **Exit Code**: 0
