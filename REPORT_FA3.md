# REPORT_FA3.md — FA3 월 감가상각 실행 + 처분

## 1. 작업 번호별 대비 표

| # | 계획 내용 | 구현 상태 | 비고 |
|---|---|---|---|
| 1 | `depreciationRun.ts`: `runMonthlyDepreciation({db, cc, month, actor, limit=100})`. `month` 형식 및 미래 월 400 거절, `status=='ACTIVE'` 쿼리 + branchScope 필터, 자산당 tx 1개 순차 밀린 달 따라잡기, 마감 월 `assertMonthOpen` 검사 및 `MONTH_LOCKED` 스킵, StrictTx(읽기 전부 후 쓰기), 전표 상태 `resolveEntryStatus`+`getPostingMode`, 잔존가 도달 시 `FULLY_DEPRECIATED` | 완료 | `src/services/finance/fixedAssets/depreciationRun.ts` (147줄, <=200줄) |
| 2 | 라우트 `POST /api/finance/fixed-assets/depreciation/run`: `canWriteFinance` 검증, 결정적 ID 멱등성 보장, `{processed, skipped, remaining, journals}` 반환 | 완료 | `src/app/api/finance/fixed-assets/depreciation/run/route.ts` (68줄, <=200줄) |
| 3 | `disposal.ts`: `disposeAsset({id, date, proceeds, memo, actor})`. 상태 ACTIVE/FULLY_DEPRECIATED 검증, `last_dep_month >= 처분월` (미완료 시 409 `DEP_NOT_CAUGHT_UP`), `assertStrictKstDate`, `assertMonthOpen`, 취득일 이후, 대금 정수>=0, 전표 `JOURNAL_DISP_{id}`, 자산 `DISPOSED`. 동일 본문 200 idempotent / 다른 본문 409. `ensureDisposalAccounts` tx 외부 선행 호출 | 완료 | `src/services/finance/fixedAssets/disposal.ts` (152줄, <=200줄), `ensureDisposalAccounts.ts` (83줄, <=200줄) |
| 4 | `dispose` 라우트: `POST /api/finance/fixed-assets/[id]/dispose`: `canWriteFinance` 검증, 본문 `{date, proceeds, memo}`, 검증 에러 및 충돌 안전 응답 | 완료 | `src/app/api/finance/fixed-assets/[id]/dispose/route.ts` (88줄, <=200줄) |

## 2. 변형 입력 테스트 목록

### `src/app/api/finance/fixed-assets/[id]/dispose/depreciationRun.test.ts`
- 동일 월 2회 호출 시 쓰기 증가 0 및 processed=0
- 2개월 밀린 자산 따라잡기(3행·3전표 순서)
- 중간 달 마감 시 앞 달만 게시 후 중단 및 skipped 사유
- 미래 월·2026-13·빈문자열·배열 입력 시 400 거절 및 쓰기 0
- 한도 100 초과 자산 101개(remaining=1, 재호출 후 0)
- 타 지점 자산 및 DISPOSED·is_deleted 자산 건너뜀(쓰기 0)
- 정률법 12개월 합=연액 및 마지막 달 캡 후 FULLY_DEPRECIATED
- 전표 postingMode 3종 처리 검증

### `src/app/api/finance/fixed-assets/[id]/dispose/disposal.test.ts`
- ensureDisposalAccounts: 914, 954 생성 및 멱등성
- 상각 미완료(409 DEP_NOT_CAUGHT_UP) 및 마감 월(409) 시 쓰기 0
- 처분일<취득일, 대금 오류, 2026-02-30 오류 시 거절 및 쓰기 0
- 처분이익, 처분손실, 본전 3경우 전표 분개 및 assertBalanced 통과
- 중복 처분: 같은 본문 200 idempotent vs 다른 본문 409
- 타 지점 자산 처분 시 403 거절 및 쓰기 0

### `depreciation/run/route.test.ts`
- 인증 실패 시 401 반환
- 권한 없는 사용자 403 반환
- 월 미입력 시 400 반환
- 정상 실행 시 200 반환

### `[id]/dispose/route.test.ts`
- 인증 실패 시 401 반환
- 권한 없는 사용자 403 반환
- 처분일자 또는 대금 미입력 시 400 반환
- 정상 처분 시 200 반환

## 3. verify 결과 요약 및 끝 10줄

```
PASS view-inline guard: 0 violations found
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
 Test Files  3 passed (3)
      Tests  20 passed (20)
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (53) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (661) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 4. owns 대조 확인
- `src/services/finance/fixedAssets/depreciationRun.ts` (일치)
- `src/services/finance/fixedAssets/disposal.ts` (일치)
- `src/services/finance/fixedAssets/ensureDisposalAccounts.ts` (일치)
- `src/app/api/finance/fixed-assets/depreciation/run/route.ts` (일치)
- `src/app/api/finance/fixed-assets/[id]/dispose/route.ts` (일치)
- `src/app/api/finance/fixed-assets/[id]/dispose/depreciationRun.test.ts` (일치)
- `src/app/api/finance/fixed-assets/[id]/dispose/disposal.test.ts` (일치)
- `depreciation/run/route.test.ts` (일치)
- `[id]/dispose/route.test.ts` (일치)
- `REPORT_FA3.md` (일치)
