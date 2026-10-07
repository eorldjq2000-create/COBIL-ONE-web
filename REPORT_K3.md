# REPORT_K3

## 1. 작업 대비 표

| 계획 항목 (PLAN.md) | 구현 내용 | 결과 |
|---|---|---|
| 1. API `GET /api/warehouse/abc-xyz` | `verifyUser` 및 `checkModuleEntitlement`로 권한 검증, `checkRateLimit('abcxyz:${company_code}', 20, 86400)`으로 일일 20회 제한 적용, Firestore `Inventory_Transactions`에서 `created_at >= 12개월 전 1일` 단일 조건 및 limit(5000) 쿼리, 메모리에서 `type === 'OUT'` 필터링, 월별 출고량 집계, 상위 최대 300품목 단가 중복 조회 방지 및 1회 조회, 누적 금액 80%/95% 기준 ABC 재산출 및 XYZ 결합 9분면 매트릭스 도출 | 완료 |
| 2. 집계 로직 200줄 분리 | `src/app/api/warehouse/abc-xyz/abcXyzSummary.ts`로 분리 (135줄, 200줄 래칫 준수) | 완료 |
| 3. 화면 `AbcXyzPanel.tsx` | 창고 대시보드 `<MovingAverageValuation />` 하단에 1줄 삽입. "분석 실행" 버튼 수동 트리거(대시보드 진입 시 자동 호출 0), 9분면 매트릭스 표, 품목별 상세 분석 결과 테이블, 빈 상태 안내, truncated 안내, 429 레이트리밋 도달 안내, 175줄 (200줄 래칫 준수) | 완료 |
| 4. 문구 정정 | `manualDrawerData.ts`:77 지점 간 이동 안내를 "이동 대상 지점과 수량을 입력하면 즉시 이동이 확정되고 이동 기록이 남습니다."로 정정 | 완료 |
| 5. 대시보드 투어 가이드 정정 | `WarehouseDashboardContent.tsx`:49 투어 가이드 설명 끝에 "창고 대시보드의 분석 실행 버튼으로 조회할 수 있습니다." 반영 | 완료 |
| 6. 다국어(i18n) 번역 4개 로케일 | `ko.json`, `en.json`, `ja.json`, `zh.json`에 신규 키 전수 반영 및 `check-i18n` 무결성 검증 통과 | 완료 |
| 7. 단위 테스트 `route.summary.test.ts` | 7개 핵심 시나리오(누적 80/95 ABC 분류, IN 제외, 0건 빈 배열, 단가 조회 1회, 429 읽기 0, 테넌트 격리 단언, 5000건 truncated) 165줄로 완벽 구성 및 전체 통과 | 완료 |

## 2. 테스트 이름

`src/app/api/warehouse/abc-xyz/route.summary.test.ts`:
1. `출고 3품목·12개월 이력 → ABC 누적 80/95 분류가 맞음(금액 큰 순 A·B·C)`
2. `IN 거래는 수요에서 제외`
3. `이력 0건 → items []`
4. `같은 품목 출고 여러 건이어도 Items 단가 조회 1회`
5. `레이트리밋 초과 → 429·Firestore 읽기 0`
6. `다른 회사 데이터 읽지 않음(경로 단언)`
7. `5000건 도달 → truncated true`

## 3. verify 실제 출력 끝 10줄

```
> my-db@1.0.0 check-i18n
> node scripts/check_i18n.js

[i18n-checker] Currently registered translation keys count: 6774
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (36) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (670) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
Exit code: 0
