# PGR35-OLDT1 완료 보고서

## 1. 수정한 파일 목록 (owns 대조)

모든 수정 파일은 `PLAN.md`의 `owns` 명세와 정확히 일치하며 범위 밖 파일 수정은 0건입니다.

| 수정 파일 | owns 명세 여부 | 변경 요약 |
|---|:---:|---|
| `src/hooks/useOrdersBranchScope.test.ts` | 일치 | 옛 usePurchaseOrders 2건을 v2 동작 기반 4건으로 교체 (fetchMock 고정, 지점 RLS 위임 검증) |
| `src/hooks/useShadowTracker.scope.test.ts` | 일치 | 옛 2건을 v2 동작 기반 5건으로 교체 (react useCallback 목 추가, apiFetch v2 headers/매핑/실패 검증) |
| `src/hooks/production/fetchProductionData.scope.test.ts` | 일치 | 옛 2건을 v2 동작 기반 6건으로 교체 (apiFetch 목 분기 주입, 4개 경로/헤더/클라이언트 후처리 검증) |
| `src/components/trade/tradeDocsRender.test.ts` | 일치 | 옛 TradeUpload 1건을 실제 폼 렌더/Gemini/Upstage 고지/버튼 disabled/READY 상태 기반 4건으로 교체 |
| `src/lib/production/ecos/types.ts` | 일치 | `DrawingDoc` 인터페이스에 `file_object_id?: string | null;` 필드 추가 (TS2353 해결) |
| `REPORT_PGR35-OLDT1.md` | 일치 | 본 완료 보고서 |

---

## 2. 옛 시험 대비 새 시험 개수 및 단언(expect) 수 비교표

옛 시험을 삭제하거나 skip/단언 완화하지 않고, v2 동작에 맞추어 개수와 단언 수를 모두 확대하였습니다.

| 대상 파일 | 옛 시험 수 | 새 시험 수 | 옛 expect 수 | 새 expect 수 | 증감 내역 |
|---|:---:|:---:|:---:|:---:|:---:|
| `src/hooks/useOrdersBranchScope.test.ts` | 5 | 7 | 12 | 17 | +2건, +5단언 |
| `src/hooks/useShadowTracker.scope.test.ts` | 2 | 5 | 4 | 15 | +3건, +11단언 |
| `src/hooks/production/fetchProductionData.scope.test.ts` | 2 | 6 | 11 | 34 | +4건, +23단언 |
| `src/components/trade/tradeDocsRender.test.ts` | 4 | 7 | 19 | 27 | +3건, +8단언 |
| **합계** | **13** | **25** | **46** | **93** | **+12건, +47단언 (증가율 +102%)** |

---

## 3. TradeUpload.tsx 렌더 문구 대조 결과

`src/components/trade/TradeUpload.tsx` 소스 코드를 사전 검증한 결과, `PLAN.md`에 명시된 문구와 소스 코드가 100% 일치함을 확인했습니다. (소스 문구 변경 없음)

- `type="file"`: Line 127 `<input type="file" ...` 존재 확인
- `올리기`: Line 151 `{t('올리기')}` 확인
- `서류 종류`: Line 100 `{t('서류 종류')}` 확인
- `준비 중`: IDLE 상태 렌더 시 포함되지 않음 확인
- `Google Gemini`: Line 141 외부 전송 고지 문구 내 정확히 일치 확인
- `Upstage`: Line 141 외부 전송 고지 문구 내 정확히 일치 확인
- `읽기 시작`: Line 74 `{t('읽기 시작')}` 확인
- `나중에 읽기`: Line 70 `{t('나중에 읽기')}` 확인
- 버튼 disabled: 파일 미선택 시 `isUploadDisabled`에 의해 `disabled` 속성 정상 적용 확인

---

## 4. 검증 실행 결과 (Verify Foreground Commands)

### 4.1 단위 시험 4개 파일 (포그라운드)
명령: `npx vitest run src/hooks/useOrdersBranchScope.test.ts src/hooks/useShadowTracker.scope.test.ts src/hooks/production/fetchProductionData.scope.test.ts src/components/trade/tradeDocsRender.test.ts`
- Exit Code: `0`
- 요약 원문:
```
Test Files  4 passed (4)
     Tests  25 passed (25)
  Start at  19:02:22
  Duration  435ms (transform 329ms, setup 0ms, import 572ms, tests 128ms, environment 0ms)
```

### 4.2 생산 UI 시험 4개 파일 (DrawingDoc 타입 반영 영향 시험, 포그라운드)
명령: `npx vitest run -c vitest.ui.config.mts src/components/production/ecos/__tests__/bom_eco.ui.test.tsx src/components/production/__tests__/routing_tracker.ui.test.tsx src/components/production/__tests__/production_orders.ui.test.tsx src/app/[lang]/production/__tests__/bom.ui.test.tsx`
- Exit Code: `0`
- 요약 원문:
```
Test Files  4 passed (4)
     Tests  11 passed (11)
  Start at  19:02:28
  Duration  5.05s (transform 319ms, setup 0ms, import 1.47s, tests 348ms, environment 2.61s)
```

### 4.3 전체 TypeScript 검사 (`npx tsc --noEmit`)
명령: `npx tsc --noEmit`
- 본 레인 수정 파일(5개 파일) 및 관련 파일(`bom_eco.ui.test.tsx`) 타입 오류: **0건 (완전 해결)**
- 기존 `src/components/production/ecos/__tests__/bom_eco.ui.test.tsx(187,7): error TS2353` 오류가 `DrawingDoc` 타입 확장을 통해 해결됨.
- 다른 레인(재무 담당 레인) 소관 잔여 타입 오류 원문 (본 작업 범위 밖):
```
src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx(106,86): error TS2552: Cannot find name 'rendered'. Did you mean 'render'?
src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx(106,97): error TS2304: Cannot find name 'started'.
src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx(106,148): error TS2552: Cannot find name 'rendered'. Did you mean 'render'?
src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx(125,87): error TS2552: Cannot find name 'rendered'. Did you mean 'render'?
src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx(125,98): error TS2304: Cannot find name 'started'.
src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx(125,149): error TS2552: Cannot find name 'rendered'. Did you mean 'render'?
```

---

## 5. 미처리 항목 및 작업 중 발견 사항

1. **처리하지 못한 항목**: 없음 (`PLAN.md` 1~6단계 전 항목 100% 완료).
2. **작업 중 발견했으나 고치지 않은 항목**:
   - `src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx`의 타입 오류 6건: 재무 도메인 레인 소관 파일이며, 본 작업의 `owns` 경계를 준수하기 위해 임의 수정하지 않고 보존함.
