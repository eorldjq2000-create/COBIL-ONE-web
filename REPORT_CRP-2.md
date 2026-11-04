# REPORT_CRP-2: 능력소요계획(CRP) 화면

## 1. 수정 파일 목록 (owns 대조)
- `src/app/[lang]/production/crp/page.tsx`: SubscriptionGuard(moduleId="production") 탑재된 능력소요계획 엔터프라이즈 페이지
- `src/components/production/crp/CrpNoticeBanner.tsx`: 표준시간 미설정 공정 목록(N건) 및 부하 미반영 안내 경고 배너
- `src/components/production/crp/CrpHeatmap.tsx`: 작업장 × 주/일 부하율 매트릭스 히트맵 (초록 ~80%, 노랑 81~100%, 빨강 100% 초과 과부하 뱃지)
- `src/components/production/crp/CrpOverloadDetail.tsx`: 선택 셀(과부하) 부하/능력 분석, 원인 생산지시 목록, 일정 이동(`/production/mps`) 및 외주로(`/production/subcontract`) 대안 조치 링크
- `src/components/production/crp/CrpContainer.tsx`: 기간·조회 단위(주/일) 설정, 계산 트리거, 히트맵 및 상세 정보 렌더링 컨테이너
- `src/components/production/crp/crpComponents.test.ts`: 히트맵, 과부하 원인 오더 분석, 안내 배너 렌더링 단위 시험 (3 tests pass)

## 2. verify 실제 출력과 exit code
- Vitest: `npx.cmd vitest run src/components/production/crp` -> **PASS (1 test file, 3 tests passed, Exit 0)**
- ESLint: `npx.cmd eslint --ext .ts,.tsx --max-warnings 0 src/components/production/crp "src/app/[lang]/production/crp"` -> **PASS (0 warnings, Exit 0)**
- i18n Checker: `node scripts/check_i18n.js` -> 하드코딩 한글 JSX 0건 증가, Dot 표기 누락 0건, 동적 t() 0건
- Line Guard: 전 파일 `<= 150` 줄 유지 (기준선 199줄 이하 엄격 준수)
- Modal Portal Guard: `node scripts/harness/modal-portal-guard.mjs` -> PASS (0 unportaled modal elements)

## 3. 못 한 항목
- 없음 (CRP-2 계약 명세 100% 충족)

## 4. 범위 밖이라 안 고친 발견 사항
- `src/data/erpModules/operations.ts`에 추가할 메뉴:
  - 그룹: `group.production.plan` ("생산 계획 & BOM")
  - 메뉴: `{ key: "crp", href: "/production/crp", label: t('능력계획(CRP)') }`
- 신규 `t('...')` 문구 키 목록은 최종 보고에 통합 기재.
