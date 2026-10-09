# REPORT: E-4c 거래처 EDI 품번 대응표

## 1. 줄 수 집계 방식
- **방식**: 파트너 문서의 `itemmap_count` 필드 사용
- **동작**: `putItemMapLine`(신규 등록 시 +1), `deleteItemMapLine`(삭제 시 -1), `commitImport`(신규 행 수만큼 반영)가 동일 트랜잭션 및 원자적 배치 내에서 일관되게 증감. 5,000줄 상한 초과 시 `409 ITEMMAP_LIMIT` 반환.

## 2. 수정한 파일 목록 (owns 전수 대조)
- `src/app/api/scm/edi/partners/[id]/item-map/route.ts`
- `src/app/api/scm/edi/partners/[id]/item-map/route.test.ts`
- `src/app/api/scm/edi/partners/[id]/item-map/[sku]/route.ts`
- `src/app/api/scm/edi/partners/[id]/item-map/[sku]/route.test.ts`
- `src/app/api/scm/edi/partners/[id]/item-map/import/route.ts`
- `src/app/api/scm/edi/partners/[id]/item-map/import/route.test.ts`
- `src/services/scm/edi/itemMapService.ts`
- `src/services/scm/edi/itemMapService.test.ts`
- `src/services/scm/edi/itemMapImport.ts`
- `src/services/scm/edi/itemMapImport.test.ts`
- `REPORT_E-4c.md`

## 3. 검증 결과 및 verify 끝 10줄
- error-leak-guard: PASS (94/94)
- portal-auth-points: PASS
- tsc: PASS (exit 0)
- eslint: PASS (0 warnings, 0 errors)
- vitest: PASS (13 test files, 82 tests passed)
- line-guard: PASS (200줄 초과 파일 증가 0건)
- regex guard: PASS (typeof function / data?.() / ?.docs || 0건)

```
Test Files  13 passed (13)
     Tests  82 passed (82)
  Start at  05:08:03
  Duration  2.00s (transform 2.14s, setup 0ms, import 11.43s, tests 761ms, environment 2ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
```
