# REPORT_FA2 — 자산 마스터 서비스 + CRUD API

## 1. 작업 번호별 대비 표

| 작업 번호 | 항목 | 계약 요구사항 | 구현 내용 및 상태 |
|---|---|---|---|
| 1 | `fixedAssetStore.ts` | `createAsset`(스키마 검증→`generateDocNumber` 채번→tx 로 문서 생성, `branch_uid:docBranchUid({actor})`, `book_value=cost-opening_accumulated`, `year_start_book_value` 초기화, `acquisition_journal_id` 실존 확인), `listAssets`(orderBy created_at desc limit 200, `is_deleted` 제외, scope 필터), `updateAsset`, `softDelete` | 완료 (`fixedAssetStore.ts`, `fixedAssetErrors.ts` 분리 200줄 준수) |
| 2 | `POST /api/finance/fixed-assets` | `verifyUser`→`company_code`→`canWriteFinance`(master/admin/대표 우회)→생성. `Idempotency-Key` 헤더 필수(8~64자), 문서 ID=`FA_{key}` 결정적 생성(재전송=200 idempotent, 본문 해시 다르면 409) | 완료 (`src/app/api/finance/fixed-assets/route.ts`) |
| 3 | `GET /api/finance/fixed-assets` | `checkViewPermission(..,'canViewFinance',db,userData)` + `readBranchSwitch` + `branchScope` + `filterByScope` | 완료 (`src/app/api/finance/fixed-assets/route.ts`) |
| 4 | `PATCH /api/finance/fixed-assets/[id]` | 상각 이력(`last_dep_month!=null`) 시 `name, category, department_id, memo`만 허용, 그 외 400 `LOCKED_AFTER_DEPRECIATION`. 처분·삭제 자산 수정 409. 타 지점 문서 `BranchForbiddenError`→403 | 완료 (`src/app/api/finance/fixed-assets/[id]/route.ts`) |
| 5 | `DELETE /api/finance/fixed-assets/[id]` | 이력 0건일 때만 `is_deleted:true`, 이력 있으면 409 `USE_DISPOSAL`. 타 지점 문서 403 | 완료 (`src/app/api/finance/fixed-assets/[id]/route.ts`) |

## 2. 신규 생성 파일 (owns + parts)
- `src/services/finance/fixedAssets/fixedAssetStore.ts` (190줄)
- `src/services/finance/fixedAssets/fixedAssetErrors.ts` (신규 parts, 36줄)
- `src/app/api/finance/fixed-assets/route.ts` (122줄)
- `src/app/api/finance/fixed-assets/[id]/route.ts` (132줄)
- `src/services/finance/fixedAssets/fixedAssetStore.test.ts` (173줄)
- `src/app/api/finance/fixed-assets/route.test.ts` (176줄)
- `src/app/api/finance/fixed-assets/[id]/route.test.ts` (148줄)
- `REPORT_FA2.md`

## 3. 변형 입력 테스트 목록

| 테스트 파일 | 테스트 명칭 / 검증 항목 | 결과 |
|---|---|---|
| `fixedAssetStore.test.ts` | `createAsset: 정상 생성 및 주입 필드 무시` (branch_uid, status, accumulated_depreciation 주입 방어) | PASS |
| `fixedAssetStore.test.ts` | `createAsset: 존재하지 않는 acquisition_journal_id 거절 및 writes=0` | PASS |
| `fixedAssetStore.test.ts` | `listAssets: is_deleted 제외 및 지점 스코프 필터링` | PASS |
| `fixedAssetStore.test.ts` | `updateAsset: 상각 이력 후 cost 변경 시 거부 및 writes=0` (400 LOCKED_AFTER_DEPRECIATION) | PASS |
| `fixedAssetStore.test.ts` | `updateAsset: 처분된 자산 수정 거부 및 타 지점 사용자 거부` (409 & 403) | PASS |
| `fixedAssetStore.test.ts` | `softDelete: 상각 이력/처분 시 거절 및 정상 삭제` (409 USE_DISPOSAL & writes=1) | PASS |
| `route.test.ts` | `권한: 인증 없음 401, 쓰기권한 없음 403, master는 201` | PASS |
| `route.test.ts` | `멱등키 검증: 없음, 7자, 65자, 특수문자 -> 400 & writes=0` | PASS |
| `route.test.ts` | `본문 유효성: 배열, 문자열, cost 문자열/소수/Infinity -> 400 & writes=0` | PASS |
| `route.test.ts` | `멱등성: 동일 키 동일 본문은 200(쓰기 0회), 다른 본문은 409` | PASS |
| `route.test.ts` | `GET /api/finance/fixed-assets: 권한 및 목록 조회` | PASS |
| `[id]/route.test.ts` | `PATCH: 상각 이력 후 cost 변경 시 400 LOCKED_AFTER_DEPRECIATION & writes=0` | PASS |
| `[id]/route.test.ts` | `PATCH: 상각 이력 후 name 변경은 200 성공` | PASS |
| `[id]/route.test.ts` | `PATCH: 처분된 자산 409 및 타 지점 사용자 403 & writes=0` | PASS |
| `[id]/route.test.ts` | `DELETE: 상각 이력/처분 시 409 USE_DISPOSAL 및 타 지점 403 & writes=0` | PASS |
| `[id]/route.test.ts` | `DELETE: 이력 0건 정상 삭제 시 200 & is_deleted=true` | PASS |

## 4. verify 실행 결과 끝 10줄

```text
> my-db@1.0.0 check-i18n
> node scripts/check_i18n.js

[i18n-checker] Currently registered translation keys count: 7114
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (53) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (661) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
