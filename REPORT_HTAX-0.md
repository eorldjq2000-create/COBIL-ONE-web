# REPORT: HTAX-0 부가세 엑셀 저장 결함 수정

## 1. 수정/생성 파일 목록 (owns 대조)
- `src/app/api/finance/vat/route.ts` (183 lines <= 199): `SAVE_ITEMS` Zod 스키마 검증, 청크 병렬 `ref.create()` 저장, `ALREADY_EXISTS` 중복 감지 및 응답 `{ success, inserted, duplicates, count }`
- `src/app/api/finance/vat/route.test.ts` (95 lines <= 199): `prior_failure` 대응 — `verifyUser` mock에 `role: 'admin'` 주입 보완
- `src/app/api/finance/vat/route.htax0.test.ts` (148 lines <= 199, 신규): Zod strict 알 수 없는 키 400, 2001행 400, 같은 파일 안 동일 행 2건 seq 구분 삽입, 동일 파일 재업로드 시 inserted 0 / duplicates 누적 방지 테스트 7건
- `src/lib/finance/vat/vatItemSchema.ts` (61 lines <= 199, 신규): `vatItemSchema` (strict), `saveItemsSchema` (max 2000), `saveVatItemsBodySchema`, `buildVatDocId` (승인번호 또는 sha256 + seq 지문), `getQuarterFromDate`
- `src/lib/finance/vat/vatItemSchema.test.ts` (173 lines <= 199, 신규): 스키마 및 결정적 ID 단위 테스트 16건
- `REPORT_HTAX-0.md` (본 보고서)

## 2. 검증 (verify) 실제 실행 출력 및 Exit Code

### A. Vitest
```powershell
Set-Location C:\tmp\mydb-cloud; npx.cmd vitest run src/app/api/finance/vat src/lib/finance
```
출력:
```
 Test Files  60 passed | 1 skipped (61)
      Tests  382 passed | 1 skipped (383)
   Duration  4.49s
```
Exit Code: `0`

### B. ESLint
```powershell
Set-Location C:\tmp\mydb-cloud; npx.cmd eslint --ext .ts --max-warnings 0 src/app/api/finance/vat src/lib/finance/vat
```
출력: (출력 없음, warning 0, error 0)
Exit Code: `0`

### C. Line Guard / BOM 검증
모든 수정/생성 파일 UTF-8 no BOM 및 199줄 이하 검증 통과:
- `src/app/api/finance/vat/route.ts`: 183 lines, BOM: false
- `src/app/api/finance/vat/route.test.ts`: 95 lines, BOM: false
- `src/app/api/finance/vat/route.htax0.test.ts`: 148 lines, BOM: false
- `src/lib/finance/vat/vatItemSchema.ts`: 61 lines, BOM: false
- `src/lib/finance/vat/vatItemSchema.test.ts`: 173 lines, BOM: false

## 3. 못 한 항목
- 없음 (HTAX-0 요구사항 100% 완료).

## 4. 범위 밖이라 안 고친 발견 사항
- `src/lib/finance/vatParser.ts`: `VatTransactionItem` 인터페이스 및 집계 로직이 정의되어 있으나, HTAX-0의 `owns` 범위 밖이므로 수정하지 않고 `route.ts` 저장 시 기존 필드(`type`, `supplyAmount`, `vatAmount`, `totalAmount`, `businessName`, `businessNumber`, `date`)를 함께 저장하도록 호환성 매핑을 적용함.
- `git commit` 및 push는 계약 지침에 따라 실행하지 않고 작업 트리에 변경 사항을 보존함.
